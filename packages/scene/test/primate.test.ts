import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import {
  PRIMATE_MOODS,
  PRIMATE_POSES,
  headAndBody,
  primateBuild,
  sequenced,
  solvePrimate,
} from "../src/primate.ts";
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

const PRIMATES = [
  "chimpanzee",
  "western_gorilla",
  "bornean_orangutan",
  "lar_gibbon",
  "olive_baboon",
  "black_handed_spider_monkey",
  "ring_tailed_lemur",
];

const PINS: AssetTable = Object.fromEntries(
  [...PRIMATES, "orca"].map((n) => [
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
    nodes: [{ id: "n", use: "Primate", props }],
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

const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

void suite("Primate", () => {
  void test("its face, hand and foot anchors sit on the near side, where they are drawn", async () => {
    for (const asset of PRIMATES) {
      for (const facing of ["right", "left", "front"]) {
        for (const pose of facing === "front"
          ? ["upright", "sit"]
          : ["stand", "sit"]) {
          const f = await drawn({ asset, facing, pose });
          const what = `${asset} ${facing} ${pose}`;
          assert.ok(within(f, "eye", anchor(f, "eye"), 0.02), what);
          assert.ok(within(f, "head", anchor(f, "nose"), 0.02), what);
          assert.ok(within(f, "head", anchor(f, "mouth"), 0.02), what);
          assert.ok(within(f, "hand", anchor(f, "hand"), 0.05), what);
          assert.ok(within(f, "foot", anchor(f, "foot"), 0.05), what);
          assert.ok(anchor(f, "head")[1] > anchor(f, "mouth")[1], what);
        }
      }
    }
  });

  void test("draws a primate's parts in its poses, each keyed by its plain name", () => {
    const builds = [
      {
        crest: true,
        cheeks: true,
        ring: "white",
        mask: "black",
        saddle: "gray",
        belly: "white",
        tail: "broken",
      },
      { mane: true, mood: "display", pose: "upright" },
      { pose: "sit", mood: "feeding" },
      { pose: "hang" },
      { pose: "climb", stride: 0.3 },
      { facing: "front", pose: "sit", mood: "grooming" },
      { pose: "lie", mood: "resting", tail: "prehensile" },
    ];
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Primate!) {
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
      "chest",
      "back",
      "hand",
      "handFar",
      "foot",
      "footFar",
      "tail",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across primates", () => {
    const plain = keys(draw({}));
    for (const k of [
      "tail",
      "crest",
      "cheeks",
      "mane",
      "ring",
      "mask",
      "saddle",
      "belly",
      "food",
      "branch",
      "canine",
    ]) {
      assert.ok(!plain.has(k), k);
    }
    // Every primate grasps: a thumb on its hands unless it has none to
    // set apart, and the first toe set apart on its feet.
    assert.ok(plain.has("toe"));
    assert.ok(keys(draw({ walk: "palms" })).has("thumb"));
    assert.ok(!keys(draw({ walk: "palms", thumb: false })).has("thumb"));
    // A banded tail alternates its pale and dark rings.
    const fills = (props: Record<string, unknown>) =>
      new Set(
        draw(props)
          .marks.filter((m) => m.key.includes("/tail/"))
          .map((m) => JSON.stringify(m.fill)),
      ).size;
    assert.equal(fills({ tail: "question" }), 1);
    assert.equal(fills({ tail: "question", tailBands: 6, accent: "black" }), 2);
    // Branches come with the poses that hold them, and go with branch.
    assert.ok(keys(draw({ pose: "hang" })).has("branch"));
    assert.ok(!keys(draw({ pose: "hang", branch: false })).has("branch"));
  });

  void test("its arms and legs, and so how it stands on all fours, follow its proportions", () => {
    const limbs = (raw: Record<string, unknown>) => {
      const s = primateBuild(raw).s;
      return { arm: s.upper + s.fore, leg: s.thigh + s.shin, s };
    };
    for (const index of [70, 106, 139]) {
      const { arm, leg } = limbs({ proportions: { index } });
      assert.ok(Math.abs((100 * arm) / leg - index) < 1e-9, `${index}`);
    }
    // The tail is its share of the head and body.
    const t = limbs({ tail: "hanging", proportions: { tail: 1.4 } });
    assert.ok(Math.abs(t.s.tail / headAndBody(t.s) - 1.4) < 1e-9);
    // On all fours, longer arms raise the shoulders over the hips: the
    // back slopes up for an ape and down for a lemur's short arms.
    const pitch = (index: number, walk = "palms") =>
      solvePrimate(primateBuild({ walk, proportions: { index } })).trunk;
    assert.ok(pitch(139) > pitch(106) && pitch(106) > pitch(70));
    assert.ok(pitch(70) < 0 && pitch(106) > 10, `${pitch(70)} ${pitch(106)}`);
    // Every planted hand and foot reaches its ground.
    for (const index of [70, 97, 106, 116, 139]) {
      for (const walk of ["knuckles", "fists", "palms"]) {
        const b = solvePrimate(primateBuild({ walk, proportions: { index } }));
        for (const l of Object.values(b.limbs)) {
          assert.ok(l.short < 1e-6, `${index} ${walk}`);
        }
      }
    }
  });

  void test("it walks, swings, climbs and beats its chest by counts, at rest on whole counts", () => {
    for (let i = 0; i < 4; i++) {
      for (const c of [1, 2, 3]) {
        assert.deepEqual(sequenced(c, i, 4, 1), { along: 0, lift: 0 });
      }
    }
    const cases: [Record<string, unknown>, string, string][] = [
      [{}, "foot", "stride"],
      [{ pose: "upright" }, "foot", "stride"],
      [{ pose: "hang" }, "handFar", "stride"],
      [{ pose: "climb" }, "hand", "stride"],
      [{ pose: "upright", mood: "display" }, "hand", "beat"],
    ];
    for (const [props, limb, count] of cases) {
      const rest = draw(props);
      const what = JSON.stringify(props);
      assert.equal(
        drawing(draw({ ...props, [count]: 3 })),
        drawing(rest),
        what,
      );
      // Midway through a count something has moved.
      const moved = [0.1, 0.2, 0.35, 0.6, 0.85].some(
        (c) =>
          dist(
            anchor(draw({ ...props, [count]: 3 + c }), limb),
            anchor(rest, limb),
          ) > 0.05,
      );
      assert.ok(moved, what);
      assert.deepEqual(errors(draw({ ...props, [count]: 3.4 })), [], what);
    }
    // Walking, the near foot lifts and swings forward first.
    const step = draw({ stride: 0.12 });
    assert.ok(anchor(step, "foot")[1] > anchor(draw({}), "foot")[1] + 0.05);
    // Swinging, the hand that lets go drops below the branch.
    const hang = draw({ pose: "hang" });
    const swing = draw({ pose: "hang", stride: 0.25 });
    assert.ok(anchor(swing, "handFar")[1] < anchor(hang, "handFar")[1] - 0.1);
    // Beating, a hand comes in to the chest and goes out again.
    const display = { pose: "upright", mood: "display" };
    const chest = anchor(draw(display), "chest");
    const hand = (c: number) => anchor(draw({ ...display, beat: c }), "hand");
    assert.ok(dist(hand(0.25), chest) < dist(hand(0), chest) - 0.05);
  });

  void test("each mood changes the body as a primate's does, and a number given wins", () => {
    const calm = draw({});
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Alert raises it on its limbs and lifts its head.
    assert.ok(y(draw({ mood: "alert" }), "head") > y(calm, "head") + 0.02);
    // Display bares the canines and bristles the hair.
    assert.ok(keys(draw({ mood: "display" })).has("canine"));
    // Feeding brings the hand, holding food, to the mouth.
    const feed = draw({ pose: "sit", mood: "feeding" });
    assert.ok(keys(feed).has("food"));
    assert.ok(dist(anchor(feed, "hand"), anchor(feed, "mouth")) < 0.5);
    // Grooming bends its head over the arm the near hand works at.
    const sit = draw({ pose: "sit" });
    const groom = draw({ pose: "sit", mood: "grooming" });
    assert.ok(y(groom, "head") < y(sit, "head") - 0.02);
    assert.ok(within(groom, "armFar", anchor(groom, "hand"), 0.05));
    // The layout box holds whatever the pose, mood or gait.
    for (const pose of PRIMATE_POSES) {
      for (const facing of ["right", "front"]) {
        if ((pose === "climb" || pose === "stand") && facing === "front") {
          continue;
        }
        assert.deepEqual(box(draw({ pose, facing })), box(calm), pose);
      }
    }
    for (const f of [
      draw({ mood: "display" }),
      draw({ stride: 0.5 }),
      draw({ pose: "hang", stride: 0.3 }),
      draw({ pose: "upright", mood: "display", beat: 0.25 }),
    ]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.equal(
      drawing(draw({ mood: "alert", rise: 0, look: 0, bristle: 0 })),
      drawing(calm),
    );
    // Moving from one pose to another, each limb stays joined.
    const half = draw({ pose: "sit" }, { from: { pose: "stand" }, t: 0.5 });
    assert.deepEqual(errors(half), []);
    assert.notEqual(drawing(half), drawing(calm));
    assert.notEqual(drawing(half), drawing(sit));
  });

  void test("facing left mirrors it, and from the front it is drawn about its middle", () => {
    for (const props of [
      {},
      { pose: "sit", mood: "feeding" },
      { pose: "hang" },
    ]) {
      const right = draw(props);
      const left = draw({ ...props, facing: "left" });
      for (const k of [
        "nose",
        "eye",
        "mouth",
        "head",
        "back",
        "hand",
        "foot",
      ]) {
        const a = anchor(right, k);
        const b = anchor(left, k);
        assert.ok(
          Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
          `${JSON.stringify(props)} ${k}`,
        );
      }
    }
    const front = draw({ facing: "front", pose: "upright" });
    assert.ok(keys(front).has("eyeFar"));
    assert.ok(Math.abs(anchor(front, "nose")[0]) < 1e-9);
    assert.ok(anchor(front, "hand")[0] > 0 && anchor(front, "handFar")[0] < 0);
  });

  void test("every species stays above the ground and inside its box, in every pose, mood and gait", async () => {
    for (const asset of PRIMATES) {
      await drawn({ asset });
      for (const facing of ["right", "front"]) {
        for (const pose of PRIMATE_POSES) {
          for (const mood of PRIMATE_MOODS) {
            for (const stride of [0, 0.25, 0.5]) {
              const props = { asset, facing, pose, mood, stride };
              const f = draw(props);
              if (errors(f).length > 0) {
                continue;
              }
              const [x0, y0, x1, y1] = box(f);
              // Lying, it rests: no limb rises above the trunk.
              if (pose === "lie") {
                const top = Math.max(
                  ...f.marks
                    .filter((m) => m.key.includes("/body/"))
                    .map((m) => exactMarkBox(m).y1),
                );
                for (const m of f.marks) {
                  if (/\/(arm|armFar|leg|legFar)\//.test(m.key)) {
                    assert.ok(
                      exactMarkBox(m).y1 <= top + 1e-6,
                      `${JSON.stringify(props)} ${m.key} rises above the trunk`,
                    );
                  }
                }
              }
              for (const m of f.marks) {
                const b = exactMarkBox(m);
                const at = `${JSON.stringify(props)} ${m.key}`;
                assert.ok(b.y0 > -0.03, `${at} is ${b.y0} below the ground`);
                assert.ok(
                  b.x0 >= x0! - 1e-6 &&
                    b.x1 <= x1! + 1e-6 &&
                    b.y0 >= y0! - 1e-6 &&
                    b.y1 <= y1! + 1e-6,
                  `${at} leaves the box`,
                );
              }
            }
          }
        }
      }
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "angry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "angry".*a Primate's moods are calm, alert, display, grooming, feeding, resting/,
    );
    [e] = errors(draw({ mood: "grooming" }));
    assert.match(
      e!,
      /prop "mood": grooming takes both hands, sitting or lying, and this one's pose is "stand": give "pose": "sit" or "lie"/,
    );
    [e] = errors(draw({ pose: "squat" }));
    assert.match(e!, /prop "pose": there is no pose "squat"/);
    [e] = errors(draw({ pose: "sit", stride: 1 }));
    assert.match(
      e!,
      /prop "stride": "stride" counts steps, swings or climbing moves, and a primate sitting stays put/,
    );
    [e] = errors(draw({ pose: "upright", mood: "feeding", stride: 1 }));
    assert.match(e!, /prop "stride": .*a primate feeding keeps still/);
    [e] = errors(draw({ beat: 1 }));
    assert.match(
      e!,
      /prop "beat": "beat" counts chest beats, made standing upright in display: give "pose": "upright" and "mood": "display"/,
    );
    [e] = errors(draw({ pose: "climb", facing: "front" }));
    assert.match(e!, /prop "facing": a climbing primate faces its tree/);
    [e] = errors(draw({ facing: "front" }));
    assert.match(
      e!,
      /prop "facing": on all fours from the front its body is seen end on.*give "facing": "right" or "left", or from the front a pose it shows: "upright", "sit", "lie", "hang"/,
    );
    [e] = errors(draw({ reach: { paw: [1, 1] } }));
    assert.match(e!, /prop "reach.paw": Primate has nothing named "paw"/);
  });

  void test("its species round-trip: pinned, drawn by Primate alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Primate, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "a", use: "Primate", props: { asset: "chimpanzee" } }],
      }),
      ["chimpanzee"],
    );
    for (const name of PRIMATES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Primate");
      assert.deepEqual(s.views, ["lateral", "front"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const pose of PRIMATE_POSES) {
        for (const mood of PRIMATE_MOODS) {
          for (const facing of ["right", "front"]) {
            const props = { asset: name, pose, mood, facing };
            const f = await drawn(props);
            const refused = errors(f);
            // Every refusal names the prop it is about; the rest draw.
            for (const r of refused) {
              assert.match(r, /prop "(mood|facing)"/, JSON.stringify(props));
            }
          }
        }
        if (pose !== "sit" && pose !== "lie") {
          const f = await drawn({ asset: name, pose, stride: 0.4 });
          assert.deepEqual(errors(f), [], `${name} ${pose} stride`);
        }
      }
      // What the species says it has, it draws, in some pose or mood.
      const k = new Set(
        (
          await Promise.all(
            [
              {},
              { pose: "upright", mood: "display" },
              { pose: "sit", mood: "feeding" },
              { pose: "hang" },
              { pose: "sit" },
            ].map((p) => drawn({ asset: name, ...p })),
          )
        ).flatMap((f) => [...keys(f)]),
      );
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const chimp = (JSON.parse(text("chimpanzee")) as Asset<SpeciesBody>).body
      .build;
    const longer = await drawn({
      asset: "chimpanzee",
      proportions: { legs: 1.2 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(chimp, { proportions: { legs: 1.2 } })).marks,
    );
    const [e] = errors(await drawn({ asset: "orca" }));
    assert.match(e!, /prop "asset": "orca" is drawn by Cetacean, not Primate/);
    // A build holds what the animal is, never what it does.
    for (const k of [
      "pose",
      "mood",
      "stride",
      "beat",
      "reach",
      "rise",
      "look",
      "mouth",
      "bristle",
      "eyes",
      "facing",
      "branch",
    ]) {
      assert.ok(!BUILD_PROPS.Primate!.includes(k), k);
    }
  });
});
