import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import {
  builtAcross,
  builtByCount,
  builtPlayed,
  testShaper,
} from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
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

const SNAKES = [
  "king_cobra",
  "western_diamondback_rattlesnake",
  "ball_python",
  "common_garter_snake",
];

const PINS: AssetTable = Object.fromEntries(
  [...SNAKES, "goldfish"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Serpent"): Frame {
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
  use = "Serpent",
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

const VIPER = {
  head: "triangular",
  pupil: "slit",
  pits: "loreal",
  fangs: true,
  rattle: true,
  markings: "diamonds",
};

void suite("Serpent", () => {
  void test("its mouth is on the side the camera sees, below the eye", () => {
    for (const facing of ["right", "left"]) {
      for (const mood of ["calm", "alert", "defensive"]) {
        const f = draw({ asset: "common_garter_snake", facing, mood });
        const [mouth, eye, head] = ["mouth", "eye", "head"].map((a) =>
          anchor(f, a),
        );
        // The head anchor is the head's top: the mouth lies across the
        // eye from it.
        assert.ok(
          (mouth![1] - eye![1]) * (head![1] - eye![1]) < 0,
          `${facing} ${mood}`,
        );
      }
    }
  });

  void test("draws a snake's parts, each keyed by its plain name", () => {
    const f = draw({
      ...VIPER,
      eyeStripe: "#5e4a36",
      mood: "alert",
      mouth: 0.6,
    });
    assert.deepEqual(errors(f), []);
    const k = keys(f);
    for (const part of PLAN_PARTS.Serpent!) {
      if (part[0] === "hood") {
        continue;
      }
      assert.ok(k.has(part[0]), part[0]);
    }
    for (const a of [
      "nose",
      "mouth",
      "eye",
      "head",
      "tongue",
      "neck",
      "belly",
      "tail",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across snakes", () => {
    const plain = keys(draw({}));
    for (const k of ["rattle", "hood", "fangs", "pattern", "eyeStripe"]) {
      assert.ok(!plain.has(k), k);
    }
    assert.ok(keys(draw({ head: "hooded" })).has("hood"));
    assert.ok(keys(draw({ rattle: true })).has("rattle"));
    // Each marking keys its pieces apart, so a band never morphs into a
    // diamond: bands and rings cross the body, the rest run along it.
    const ids = (m: string) =>
      [...keys(draw({ markings: m }))].filter((k) =>
        /^(band|diamond|back|left|right|stripe)/.test(k),
      );
    assert.ok(ids("bands").some((k) => /^band\d+L$/.test(k)));
    assert.ok(ids("diamonds").some((k) => /^diamond\d+$/.test(k)));
    assert.ok(ids("blotches").some((k) => /^back\d+$/.test(k)));
    assert.ok(ids("blotches").some((k) => /^(left|right)\d+$/.test(k)));
    assert.ok(ids("stripes").includes("stripe"));
    // From above, its pattern shows whole, and the box keeps its place.
    const above = draw({ markings: "diamonds", view: "above" });
    assert.ok(keys(above).has("pattern"));
    assert.notDeepEqual(box(above), box(draw({ markings: "diamonds" })));
  });

  void test("crawling sends waves down the body, at rest on whole waves", () => {
    const rest = draw({ markings: "bands" });
    assert.deepEqual(draw({ markings: "bands", crawl: 3 }).marks, rest.marks);
    const half = draw({ markings: "bands", crawl: 3.5 });
    assert.notDeepEqual(anchor(half, "belly"), anchor(rest, "belly"));
    // Its keys, which transitions match on, hold through a wave.
    assert.deepEqual(marks(half), marks(rest));
    // The tongue flicks and the rattle buzzes, each at rest on whole counts.
    const alert = draw({ mood: "alert" });
    assert.deepEqual(draw({ mood: "alert", flick: 2 }).marks, alert.marks);
    assert.notDeepEqual(
      draw({ mood: "alert", flick: 2.125 }).marks,
      alert.marks,
    );
    // A calm snake flicking puts its tongue out between flicks.
    assert.ok(keys(draw({ flick: 1.5 })).has("tongue"));
    const rattler = draw({ rattle: true, mood: "defensive" });
    assert.deepEqual(
      draw({ rattle: true, mood: "defensive", buzz: 4 }).marks,
      rattler.marks,
    );
    assert.notDeepEqual(
      draw({ rattle: true, mood: "defensive", buzz: 4.25 }).marks,
      rattler.marks,
    );
  });

  void test("each mood changes the body as a snake's does, and a number given wins", () => {
    const calm = draw({ head: "hooded" });
    const alert = draw({ head: "hooded", mood: "alert" });
    const defensive = draw({ head: "hooded", mood: "defensive" });
    const striking = draw({ head: "hooded", mood: "striking" });
    const y = (f: Frame) => anchor(f, "head")[1];
    // Alert raises the head; defensive rears the forebody higher still.
    assert.ok(y(alert) > y(calm) + 0.05);
    assert.ok(y(defensive) > y(alert) + 0.1);
    // Alert puts the tongue out; striking opens the mouth.
    assert.ok(!keys(calm).has("tongue") && keys(alert).has("tongue"));
    assert.ok(!keys(calm).has("gape") && keys(striking).has("gape"));
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [alert, defensive, striking]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.deepEqual(
      draw({ head: "hooded", mood: "defensive", rear: 0, coil: 0, spread: 0 })
        .marks.map((m) => m.key)
        .filter((k) => /tail/.test(k)).length > 0,
      true,
    );
    assert.deepEqual(
      anchor(draw({ head: "hooded", mood: "alert", rear: 0 }), "head"),
      anchor(draw({ head: "hooded", spread: 0.45, flick: 0 }), "head"),
    );
  });

  void test("facing left mirrors it", () => {
    const right = draw(VIPER);
    const left = draw({ ...VIPER, facing: "left" });
    for (const k of ["nose", "eye", "tail", "belly"]) {
      const a = anchor(right, k);
      const b = anchor(left, k);
      assert.ok(
        Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
        k,
      );
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "hungry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "hungry".*a Serpent's moods are calm, alert, defensive, striking/,
    );
    [e] = errors(draw({ mood: "strikin" }));
    assert.match(e!, /did you mean "striking"/);
    [e] = errors(draw({ marks: 4 }));
    assert.match(e!, /prop "marks": "marks" counts .*give "markings" too/);
    [e] = errors(draw({ spread: 1 }));
    assert.match(
      e!,
      /prop "spread": "spread" opens a cobra's hood, and this snake's head is "narrow": give "head": "hooded", or leave "spread" out/,
    );
    [e] = errors(draw({ buzz: 2 }));
    assert.match(e!, /prop "buzz"/);
    assert.match(e!, /rattle/);
    [e] = errors(draw({ head: "flat" }));
    assert.match(e!, /prop "head"/);
    assert.match(e!, /triangular/);
  });

  void test("its species round-trip: pinned, drawn by Serpent alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Serpent, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "c", use: "Serpent", props: { asset: "king_cobra" } }],
      }),
      ["king_cobra"],
    );
    for (const name of SNAKES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Serpent");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const mood of ["calm", "alert", "defensive", "striking"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset: name, mood, view, crawl: 0.4 });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws: at rest, or with its
      // tongue out and its mouth open.
      const k = new Set([
        ...keys(await drawn({ asset: name })),
        ...keys(await drawn({ asset: name, mood: "alert", mouth: 0.6 })),
      ]);
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const cobra = (JSON.parse(text("king_cobra")) as Asset<SpeciesBody>).body
      .build;
    const longer = await drawn({
      asset: "king_cobra",
      proportions: { length: 1.6 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(cobra, { proportions: { length: 1.6 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "goldfish" }));
    assert.match(e!, /prop "asset": "goldfish" is drawn by Fish, not Serpent/);
    [e] = errors(await drawn({ asset: "king_cobra" }, "Fish"));
    assert.match(e!, /"king_cobra" is drawn by Serpent, not Fish/);
    // A build holds what the snake is, never what it does.
    for (const k of [
      "mood",
      "crawl",
      "flick",
      "buzz",
      "mouth",
      "rear",
      "coil",
      "strike",
      "spread",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Serpent!.includes(k), k);
    }
  });

  void test("a frame of a flick or a gape builds the head, the body as it was", async () => {
    // A tongue's flick or the mouth opening leaves the body where it was:
    // each segment drawn from the same stations is the segment drawn
    // before (tube.ts's drawSegments, finely), so a frame builds the head.
    for (const asset of SNAKES) {
      for (const count of ["flick", "mouth"]) {
        const { made, errors } = await builtByCount(
          "Serpent",
          { asset },
          count,
          PINS,
        );
        const name = `${asset} ${count}`;
        assert.deepEqual(errors, [], name);
        assert.ok(made < 2500, `${name}: ${made}`);
      }
    }
  });

  void test("a crawl played over six seconds builds a few segments a frame", async () => {
    // Each segment is carried from the body kept at the nearest of 32
    // points of the crawl's wave, those bodies drawn a few segments a
    // frame ahead of the crawl (tube.ts's Waves): no frame draws a whole
    // body but the first to leave rest, which has had no frame to draw
    // ahead, and once round, a crawl draws nothing new.
    const { each, errors } = await builtAcross(
      "Serpent",
      { asset: "ball_python" },
      "crawl",
      PINS,
      3,
      360,
    );
    assert.deepEqual(errors, []);
    const over = each.flatMap((n, i) =>
      n > 12500 ? [`frame ${i + 1}: ${n}`] : [],
    );
    assert.ok(over.length <= 1, over.join(", "));
    const laps = each.slice(120);
    assert.ok(Math.max(...laps) < 5000, `${Math.max(...laps)}`);
  });

  // Warming is removed (notebooks/authoring.md, 2026-12-17), and with it
  // what this measured; tube.ts's Waves go next.
  void test.skip("a coil or a strike played after the beat is drawn builds no frame past a phone's", async () => {
    // The player draws the bodies at every point a beat's values pass
    // before it plays (warm.ts, tube.ts's keepWaves): 65 of the coil and
    // 33 of the strike, so near that a frame carries its segments from
    // the nearest. Coiling, a python built 33,000 numbers in a frame with
    // 17; striking from the defensive pose, a cobra 17,000 with 9. After
    // the crawl, which measures the python's build drawn afresh.
    for (const [asset, mood, drive] of [
      ["ball_python", "calm", "coil"],
      ["king_cobra", "defensive", "strike"],
    ] as const) {
      const { each, errors } = await builtPlayed(
        "Serpent",
        { asset, mood },
        drive,
        PINS,
        1,
      );
      assert.deepEqual(errors, [], asset);
      const over = each.flatMap((n, i) =>
        n > 12500 ? [`frame ${i + 1}: ${n}`] : [],
      );
      assert.deepEqual(over, [], `${asset} ${drive}`);
    }
  });
});
