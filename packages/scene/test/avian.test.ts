/**
 * Avian's penguins and waders: the options that draw them, their gaits
 * counted to rest on whole counts, their moods, their refusals, and
 * their species' round trip. The rest of Avian is in rigs.test.ts.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { union } from "../src/geometry.ts";
import { AVIAN_POSES } from "../src/avian.ts";
import { LIFT_PARTS } from "../src/avian-lift.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { transformPath } from "../src/path.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, overBuild, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { insidePolygon } from "../src/tube.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const PENGUINS = ["emperor_penguin", "adelie_penguin", "african_penguin"];
const WADERS = ["american_flamingo", "great_blue_heron", "white_stork"];

/** A wing's parts drawn only with "feathers", and with "bones" too. */
const FEATHERED = [
  "primaries",
  "secondaries",
  "coverts",
  "alula",
  "humerus",
  "radius",
  "ulna",
  "hand",
];

/** The parts drawn only at a nest. */
const NESTED = ["nest", "chick", "gape", "food"];

/** The parts drawn only as a bird lays. */
const LAYING = [
  "ovary",
  "oviduct",
  "infundibulum",
  "magnum",
  "isthmus",
  "shellGland",
  "vagina",
];

const PINS: AssetTable = Object.fromEntries(
  [
    ...PENGUINS,
    ...WADERS,
    "common_ostrich",
    "peregrine_falcon",
    "bald_eagle",
    "mallard",
    "american_robin",
    "ruby_throated_hummingbird",
    "barn_owl",
    "chicken",
    "rock_pigeon",
  ].map((n) => [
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

/** A penguin and a wader composed from their options alone. */
const PENGUIN = {
  flippers: true,
  feet: "webbed",
  posture: 80,
  proportions: { length: 1.35, height: 1.05, girth: 0.85, tail: 0.3 },
};
const WADER = {
  legs: "long",
  beak: "long",
  posture: 20,
  proportions: { neck: 17, height: 1.1, beak: 1.8 },
};

/** A species' build, as its asset holds it. */
function build(name: string): Record<string, unknown> {
  return (JSON.parse(text(name)) as Asset<SpeciesBody>).body.build;
}

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Avian", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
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

/** A mark's outlines on the page, its curves flattened. */
function outlines(m: Frame["marks"][number]): Vec[][] {
  return transformPath(m.path, m.matrix).map(({ pts }) => {
    const out: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        const on = (d: 0 | 1): number =>
          (1 - t) ** 3 * pts[i + d]! +
          3 * t * (1 - t) ** 2 * pts[i + 2 + d]! +
          3 * t * t * (1 - t) * pts[i + 4 + d]! +
          t ** 3 * pts[i + 6 + d]!;
        out.push([on(0), on(1)]);
      }
    }
    return out;
  });
}

/** Whether `p` lies within `by` of the segment from `a` to `b`. */
function nearSegment(a: Vec, b: Vec, p: Vec, by: number): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) <= by;
}

/** The drawing, its box and anchors, as one comparable value. */
function drawing(f: Frame): string {
  const n = f.nodes.get("n")!;
  return JSON.stringify({ marks: f.marks, box: n.box, anchors: n.anchors });
}

/** The box of the marks under a keyed part. */
function boxOf(f: Frame, part?: string): Box {
  return f.marks
    .filter((m) => part === undefined || m.key.split("/").includes(part))
    .filter((m) => !m.key.includes("gullet"))
    .map(markBox)
    .reduce((a, b) => ({
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    }));
}

/** Whether a point lies in the box of a mark under a keyed part. */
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

void suite("Avian's penguins and waders", () => {
  void test("each option draws the part it names", () => {
    const has = (props: Record<string, unknown>, part: string) =>
      keys(draw(props)).has(part);
    assert.ok(has(WADER, "neck"));
    assert.ok(has(WADER, "ankle") && has(WADER, "shin"));
    assert.ok(!has({}, "ankle"));
    assert.ok(has({ feet: "webbed" }, "web"));
    assert.ok(!has({}, "web"));
    assert.ok(has({ plumage: { ear: "#f3b33d" } }, "earPatch"));
    assert.ok(has({ plumage: { eyeRing: "#ffffff" } }, "eyeRing"));
    assert.ok(has({ plumage: { stripe: "#ffffff" } }, "stripe"));
    assert.ok(has({ plumage: { crown: "#1f2226" } }, "crown"));
    assert.ok(has({ plumage: { band: "#1f2226" } }, "band"));
    assert.ok(has({ plumage: { primaries: "#1a1a1d" } }, "primaries"));
    assert.ok(has({ beak: "bent", plumage: { billTip: "#000" } }, "upperTip"));
    // A flipper is a stiff wing: narrower than a wing of the same length.
    const wing = boxOf(draw({ posture: 80 }), "wing");
    const flipper = boxOf(draw({ posture: 80, flippers: true }), "wing");
    assert.ok(
      flipper.x1 - flipper.x0 < (wing.x1 - wing.x0) * 0.9,
      `${flipper.x1 - flipper.x0} ${wing.x1 - wing.x0}`,
    );
    // Long legs stand the body high; a penguin's barely show.
    const legs = (f: Frame) => {
      const all = boxOf(f);
      return (boxOf(f, "leg").y1 - all.y0) / (all.y1 - all.y0);
    };
    assert.ok(legs(draw(WADER)) > 1.5 * legs(draw({})));
    assert.ok(legs(draw(PENGUIN)) < 0.2, `${legs(draw(PENGUIN))}`);
  });

  void test("it waddles, walks and swims by counts, at rest on whole counts", () => {
    for (const build of [PENGUIN, WADER]) {
      const rest = draw(build);
      assert.equal(drawing(draw({ ...build, stride: 2 })), drawing(rest));
      const step = draw({ ...build, stride: 2.5 });
      assert.notEqual(drawing(step), drawing(rest));
      assert.deepEqual(errors(step), []);
    }
    // A penguin rocks one way on one step and back on the next, which
    // in profile swings its flippers out and back.
    const lean = (s: number) =>
      anchor(draw({ ...PENGUIN, stride: s }), "wing")[0] -
      anchor(draw(PENGUIN), "wing")[0];
    assert.ok(Math.abs(lean(0.5)) > 0.05, `${lean(0.5)}`);
    assert.ok(Math.sign(lean(0.5)) === -Math.sign(lean(1.5)));
    // A wader lifts a foot clear of the ground mid-step.
    const ground = boxOf(draw(WADER)).y0;
    const mid = draw({ ...WADER, stride: 0.5 });
    const lifted = [boxOf(mid, "leg").y0, boxOf(mid, "legFar").y0];
    assert.ok(Math.max(...lifted) > ground + 0.1, lifted.join(" "));
    // Underwater a penguin flies: level, the flippers beating by counts.
    const swim = { ...PENGUIN, pose: "swim" };
    const still = draw(swim);
    assert.equal(drawing(draw({ ...swim, flap: 3 })), drawing(still));
    const beat = (f: number) =>
      anchor(draw({ ...swim, flap: f }), "wing")[1] - anchor(still, "wing")[1];
    assert.ok(Math.sign(beat(3.25)) !== Math.sign(beat(3.75)));
    const body = boxOf(still, "body");
    assert.ok(body.x1 - body.x0 > body.y1 - body.y0, "level");
    // On its belly, low and long.
    const sled = boxOf(draw({ ...PENGUIN, pose: "toboggan" }));
    assert.ok(sled.x1 - sled.x0 > 1.5 * (sled.y1 - sled.y0));
  });

  void test("a wader rests on one leg and feeds at the water", () => {
    for (const name of WADERS) {
      const calm = draw({ asset: name });
      const ground = boxOf(calm).y0;
      const rest = draw({ asset: name, pose: "rest" });
      const feet = [boxOf(rest, "leg").y0, boxOf(rest, "legFar").y0];
      assert.ok(Math.min(...feet) < ground + 0.05, `${name} ${feet.join(" ")}`);
      assert.ok(Math.max(...feet) > ground + 0.3, `${name} ${feet.join(" ")}`);
      // Its neck reaches the head down to the water, the legs straight.
      const peck = draw({ asset: name, pose: "peck" });
      assert.ok(boxOf(peck, "head").y0 < ground + 0.35, name);
    }
    // A bent bill feeds upside down: its tip points back at the legs.
    const flamingo = draw({ asset: "american_flamingo", pose: "peck" });
    assert.ok(anchor(flamingo, "beak")[0] < anchor(flamingo, "eye")[0]);
    // Its neck bows forward and down from the breast and hooks back, so
    // the head hangs at the water under the bird, not out ahead of it.
    const breast = boxOf(flamingo, "body").x1;
    assert.ok(boxOf(flamingo, "head").x0 < breast, "under the bird");
    // A straight bill strikes forward and down, out beyond the breast.
    const heron = draw({ asset: "great_blue_heron", pose: "peck" });
    assert.ok(anchor(heron, "beak")[1] < anchor(heron, "eye")[1]);
    assert.ok(boxOf(heron, "head").x0 > boxOf(heron, "body").x1, "out ahead");
  });

  void test("a long neck grows out of the body: its base always lies inside the outline", async () => {
    // A part's outline as drawn, in the scene, eight points to a curve. The neck's
    // ribbon starts at one side of its base and ends at the other.
    const outline = (f: Frame, part: string): Vec[] => {
      const marks = f.marks.filter((m) => m.key.split("/").at(-1) === part);
      assert.equal(marks.length, 1, part);
      const { pts } = transformPath(marks[0]!.path, marks[0]!.matrix)[0]!;
      const out: Vec[] = [];
      const steps = 8;
      for (let i = 0; i + 7 < pts.length; i += 6) {
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const at = (c: number): number =>
            (1 - t) ** 3 * pts[i + c]! +
            3 * (1 - t) ** 2 * t * pts[i + 2 + c]! +
            3 * (1 - t) * t ** 2 * pts[i + 4 + c]! +
            t ** 3 * pts[i + 6 + c]!;
          out.push([at(0), at(1)]);
        }
      }
      return out;
    };
    const built = {
      legs: "long",
      beak: "long",
      posture: 35,
      proportions: { neck: 12, girth: 0.7 },
    };
    const birds: Record<string, unknown>[] = [
      ...WADERS.map((asset) => ({ asset })),
      { asset: "common_ostrich" },
      { ...built, proportions: { neck: 2 } },
      built,
      { ...built, proportions: { neck: 20, head: 1.4 } },
    ];
    const shown: Record<string, unknown>[] = [];
    for (const facing of ["right", "left"]) {
      // Sliding on the belly and swimming under water are a penguin's.
      for (const pose of AVIAN_POSES.filter(
        (p) => p !== "toboggan" && p !== "swim",
      )) {
        for (const amount of [0.5, 1]) {
          shown.push({ facing, pose, amount });
        }
      }
      for (const mood of ["calm", "alert", "stalking", "display"]) {
        shown.push({ facing, mood });
        shown.push({ facing, mood, pose: "peck" });
      }
      for (const stride of [0.25, 0.5, 1.5]) {
        shown.push({ facing, stride });
        shown.push({ facing, stride, pose: "run" });
      }
      shown.push({ facing, neck: 0 }, { facing, neck: 1 });
    }
    await draw({ asset: "common_ostrich" }).pending;
    for (const bird of birds) {
      for (const props of shown) {
        if (
          bird.asset === "common_ostrich" &&
          ["fly", "rest"].includes(String(props.pose))
        ) {
          continue;
        }
        const f = draw({ ...bird, ...props });
        const says = `${JSON.stringify({ ...bird, ...props })} ${errors(f).join()}`;
        assert.deepEqual(errors(f), [], says);
        const body = outline(f, "body");
        const neck = outline(f, "neck");
        for (const side of [neck[0]!, neck.at(-8)!]) {
          assert.ok(insidePolygon(body, side), `${says} ${side.join(" ")}`);
        }
      }
    }
  });

  void test("a wader's tucked leg folds back at the ankle, its foot under the belly", () => {
    // Marks keyed under the near leg: its shin and shank, as lines.
    const bone = (f: Frame, part: string): [Vec, Vec] => {
      const m = f.marks.find((x) => x.key.endsWith(`/leg/${part}`))!;
      const pts = m.path[0]!.pts;
      return [
        [pts[0]!, pts[1]!],
        [pts.at(-2)!, pts.at(-1)!],
      ];
    };
    const len = (s: [Vec, Vec]) =>
      Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
    for (const name of WADERS) {
      const calm = draw({ asset: name });
      const rest = draw({ asset: name, pose: "rest" });
      const [top, ankle] = bone(rest, "shin");
      const [, foot] = bone(rest, "shank");
      const body = boxOf(rest, "body");
      // The ankle is behind where the shin leaves the body and below
      // the belly; the shank folds forward again, the foot ahead of the
      // ankle, under the body.
      assert.ok(ankle[0] < top[0] - 0.3, `${name} ankle back`);
      assert.ok(ankle[1] < body.y0, `${name} ankle below`);
      assert.ok(foot[0] > ankle[0] + 0.3, `${name} foot forward`);
      assert.ok(foot[1] > ankle[1], `${name} foot up`);
      // Each bone keeps its length folded.
      for (const part of ["shin", "shank"]) {
        assert.ok(
          Math.abs(len(bone(rest, part)) - len(bone(calm, part))) < 1e-6,
          `${name} ${part}`,
        );
      }
      // Folded into the feathers, it is drawn behind the body.
      const order = rest.marks.map((m) => m.key);
      const first = (k: string) => order.findIndex((x) => x.includes(k));
      assert.ok(first("/leg/") < first("/body"), name);
    }
  });

  void test("bones draws the knee inside the body, above the ankle", async () => {
    for (const name of [...WADERS, "mallard", "peregrine_falcon"]) {
      const plain = draw({ asset: name });
      assert.ok(!keys(plain).has("knee"), name);
      assert.equal(plain.nodes.get("n")!.anchors["knee"], undefined, name);
      const f = draw({ asset: name, bones: true });
      for (const k of ["femur", "knee", "tibiotarsus", "hipJoint"]) {
        assert.ok(keys(f).has(k), `${name} ${k}`);
      }
      const knee = anchor(f, "knee");
      assert.ok(within(f, "body", knee), `${name} knee in the body`);
      // Every other mark draws as without the bones.
      assert.deepEqual(
        f.marks.filter((m) => !m.key.includes("/bones/")),
        plain.marks,
        name,
      );
    }
    // A long leg's knee lies above the ankle, up the shin's own line.
    const flamingo = draw({ asset: "american_flamingo", bones: true });
    const ankle = boxOf(flamingo, "ankle");
    assert.ok(anchor(flamingo, "knee")[1] > ankle.y1 + 1, "above the ankle");
    // Named only while drawn, and the refusal says where it is.
    const label = (props: Record<string, unknown>) =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Avian", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: "n.knee", text: "knee" }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    await label({ asset: "american_flamingo" }).pending;
    const e = errors(label({ asset: "american_flamingo" }));
    assert.equal(e.length, 1, e.join(" "));
    assert.match(e[0]!, /"n\.knee" is not drawn now/);
    assert.match(e[0]!, /is its ankle.*give "bones": true/);
    assert.deepEqual(
      errors(label({ asset: "american_flamingo", bones: true })),
      [],
    );
  });

  void test("feathers draws each flight feather from its own bone, as many as its species has", async () => {
    const quills = (f: Frame, part: string): number =>
      new Set(
        f.marks
          .map((m) => m.key.split("/"))
          .filter((k) => k.includes(part))
          .map((k) => k[k.indexOf(part) + 1]),
      ).size;
    for (const [asset, primaries, secondaries] of [
      ["american_robin", 10, 10],
      ["white_stork", 12, 10],
      ["american_flamingo", 12, 10],
      ["ruby_throated_hummingbird", 10, 6],
    ] as const) {
      const f = await drawn({ asset, feathers: true, pose: "fly" });
      assert.deepEqual(errors(f), [], asset);
      assert.equal(quills(f, "primaries"), primaries, asset);
      assert.equal(quills(f, "secondaries"), secondaries, asset);
      for (const k of ["coverts", "alula"]) {
        assert.ok(keys(f).has(k), `${asset} ${k}`);
      }
      assert.ok(!keys(f).has("ulna"), asset);
      const bones = keys(
        draw({ asset, feathers: true, pose: "fly", bones: true }),
      );
      for (const k of ["humerus", "radius", "ulna", "hand"]) {
        assert.ok(bones.has(k), `${asset} ${k}`);
      }
    }
  });

  void test("the primaries reach the wing's tip and the secondaries lie inside them, open and folded", () => {
    for (const asset of ["american_robin", "mallard", "bald_eagle"]) {
      for (const pose of ["perch", "fly"]) {
        const f = draw({ asset, feathers: true, pose });
        const [p, s] = [boxOf(f, "primaries"), boxOf(f, "secondaries")];
        // The tip is the end farthest back, folded, and highest, raised.
        assert.ok(
          pose === "fly" ? p.y1 > s.y1 + 0.1 : p.x0 < s.x0 - 0.02,
          `${asset} ${pose}`,
        );
      }
    }
  });

  void test("a wing's two rows of flight feathers are parts without feathers too", () => {
    for (const asset of ["american_robin", "mallard", "peregrine_falcon"]) {
      const k = keys(draw({ asset }));
      assert.ok(k.has("primaries") && k.has("secondaries"), asset);
    }
  });

  void test("a wing part drawn only feather by feather is named, at rest, with the prop that draws it", async () => {
    const said = async (props: Record<string, unknown>, part: string) => {
      const scene = (p: Record<string, unknown>): Frame =>
        evaluateScene(
          {
            name: "t",
            nodes: [
              { id: "n", use: "Avian", props: p },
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
      await scene(props).pending;
      return errors(scene(props)).join(" ");
    };
    const robin = { asset: "american_robin", pose: "fly" };
    assert.match(await said(robin, "coverts"), /give "feathers": true/);
    assert.match(await said(robin, "alula"), /give "feathers": true/);
    assert.match(
      await said({ ...robin, feathers: true }, "ulna"),
      /give "bones": true/,
    );
    assert.match(
      await said({ asset: "barn_owl" }, "secondaries"),
      /"feathers": true/,
    );
    assert.equal(await said(robin, "secondaries"), "");
    for (const part of ["coverts", "alula", "ulna", "humerus"]) {
      assert.equal(
        await said({ ...robin, feathers: true, bones: true }, part),
        "",
        part,
      );
    }
  });

  void test("a bobbing walk holds the eye still on the ground through each hold, at the pace the guide gives", async () => {
    // Placed 6 wide and moved 0.14 of that a step, as the guide says.
    const at = async (asset: string, s: number): Promise<Frame> => {
      const scene = (): Frame =>
        evaluateScene(
          {
            name: "t",
            nodes: [
              {
                id: "n",
                use: "Avian",
                props: { asset, stride: s, bob: true },
                place: [{ center: [-2 + 0.84 * s, 0] }, { width: 6 }],
              },
            ],
            params: {},
            camera: {},
          },
          STANDARD_COMPONENTS,
          shaper,
          { assets: PINS },
        );
      await scene().pending;
      return scene();
    };
    const middle = (f: Frame, re: RegExp): number => {
      const boxes = f.marks.filter((m) => re.test(m.key)).map(markBox);
      return (
        (Math.min(...boxes.map((b) => b.x0)) +
          Math.max(...boxes.map((b) => b.x1))) /
        2
      );
    };
    for (const asset of ["rock_pigeon", "chicken", "great_blue_heron"]) {
      // The second step: the far foot swings, the near one is planted.
      const f0 = await at(asset, 1.35);
      const eye = middle(f0, /\/eye/);
      const foot = middle(f0, /\/leg\/toe/);
      for (const s of [1.5, 1.7, 1.9, 2]) {
        const f = await at(asset, s);
        assert.deepEqual(errors(f), [], asset);
        assert.ok(Math.abs(middle(f, /\/eye/) - eye) < 0.01, `${asset} ${s}`);
        assert.ok(
          Math.abs(middle(f, /\/leg\/toe/) - foot) < 0.01,
          `${asset} ${s}`,
        );
      }
      // The thrust carries the head forward as far as a step.
      const before = middle(await at(asset, 1), /\/eye/);
      assert.ok(Math.abs(eye - before - 0.84) < 0.02, `${asset} thrust`);
    }
  });

  void test("bob is refused where a bird walks without it, or faces you", () => {
    // The birds that bob, and no others, do it by their build.
    const bobs = (asset: string): boolean =>
      (JSON.parse(text(asset)) as Asset<SpeciesBody>).body.build["bob"] ===
      true;
    for (const asset of ["rock_pigeon", "chicken", "great_blue_heron"]) {
      assert.ok(bobs(asset), asset);
    }
    for (const asset of ["mallard", "bald_eagle", "common_ostrich"]) {
      assert.ok(!bobs(asset), asset);
    }
    for (const [props, why] of [
      [{ asset: "mallard", stride: 0.5, bob: true }, /webbed feet/],
      [{ ...PENGUIN, stride: 0.5, bob: true }, /webbed feet/],
      [{ asset: "bald_eagle", stride: 0.5, bob: true }, /birds of prey/],
      [{ asset: "rock_pigeon", face: "front", stride: 0.5 }, /"face": "side"/],
    ] as [Record<string, unknown>, RegExp][]) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, e.join(" "));
      assert.match(e[0]!, /prop "bob": /);
      assert.match(e[0]!, why);
    }
  });

  void test("lay forms an egg down the oviduct, as long in each section as a hen's is, and lays it", async () => {
    const at = async (lay: number): Promise<Frame> =>
      drawn({ asset: "chicken", lay });
    const has = (f: Frame, path: string): boolean =>
      f.marks.some((m) => m.key.includes(path));
    const middle = (f: Frame, part: string): Vec => {
      const b = boxOf(f, part);
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    const f = await at(0.5);
    assert.deepEqual(errors(f), []);
    for (const k of [
      "ovary",
      "infundibulum",
      "magnum",
      "isthmus",
      "shellGland",
      "vagina",
      "egg",
    ]) {
      assert.ok(keys(f).has(k), k);
    }
    // A yolk taken in, then wrapped in white, then shelled.
    const yolk = await at(0.005);
    assert.ok(has(yolk, "egg/yolk") && !has(yolk, "egg/white"));
    const white = await at(0.08);
    assert.ok(has(white, "egg/white") && !has(white, "egg/shell"));
    assert.ok(within(white, "magnum", middle(white, "egg"), 0.05));
    // Most of a day in the shell gland, the shell built over it.
    for (const lay of [0.3, 0.6, 0.9]) {
      const g = await at(lay);
      assert.ok(has(g, "egg/shell"), `${lay}`);
      assert.ok(within(g, "shellGland", middle(g, "egg"), 0.05), `${lay}`);
    }
    // Laid, it rests on the ground under the tail, behind the body.
    const laid = await at(1);
    const all = boxOf(laid);
    const egg = boxOf(laid, "egg");
    assert.ok(egg.y0 - all.y0 < 0.03 * (all.y1 - all.y0));
    assert.ok(egg.x1 < middle(laid, "body")[0]);
    // One ovary and one oviduct, the left; none drawn at rest.
    assert.equal(
      f.marks.filter((m) => m.key.endsWith("/ovary/tissue")).length,
      1,
    );
    const plain = await drawn({ asset: "chicken" });
    assert.ok(!keys(plain).has("oviduct"));
  });

  void test("lay keeps the egg in each section for the table's share of its time", async () => {
    // Measured on the drawing: the white comes as the egg enters the
    // magnum, its membranes the isthmus, its shell the shell gland, and
    // the shell is whole as it leaves it.
    const egg = async (lay: number) =>
      (await drawn({ asset: "chicken", lay })).marks.filter((m) =>
        m.key.includes("/egg/"),
      );
    const first = async (
      seen: (marks: Awaited<ReturnType<typeof egg>>) => boolean,
    ): Promise<number> => {
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        [lo, hi] = seen(await egg(mid)) ? [lo, mid] : [mid, hi];
      }
      return hi;
    };
    const part = (name: string) => (marks: Awaited<ReturnType<typeof egg>>) =>
      marks.some((m) => m.key.endsWith(`/${name}`));
    const magnum = await first(part("white"));
    const isthmus = await first(part("membrane"));
    const gland = await first(part("shell"));
    const out = await first((marks) =>
      // Whole: as opaque as the yolk it covers, which shows the egg's own.
      marks.some(
        (m) =>
          m.key.endsWith("/shell") &&
          m.opacity >
            0.999 * marks.find((y) => y.key.endsWith("/yolk"))!.opacity,
      ),
    );
    // Penn State's hours: a quarter in the infundibulum, 3 in the
    // magnum, 1.25 in the isthmus and 20.75 in the shell gland.
    const hours = [0.25, 3, 1.25, 20.75];
    const spent = [magnum, isthmus - magnum, gland - isthmus, out - gland];
    const total = spent.reduce((a, b) => a + b, 0);
    const whole = hours.reduce((a, b) => a + b, 0);
    for (const [i, h] of hours.entries()) {
      assert.ok(
        Math.abs(spent[i]! / total - h / whole) < 0.002,
        `section ${i}: ${spent[i]! / total} against ${h / whole}`,
      );
    }
  });

  void test("incubation cuts the egg open: the chick grows on its yolk and takes it in", () => {
    const at = (incubation: number, asset = "chicken") =>
      draw({ asset, stage: "egg", incubation });
    const area = (f: Frame, part: string): number => {
      if (!keys(f).has(part)) {
        return 0;
      }
      const b = boxOf(f, part);
      return (b.x1 - b.x0) * (b.y1 - b.y0);
    };
    const day = (d: number) => d / 21;
    // The embryo's marks of a part, each whole, whatever lies over it.
    const of = (f: Frame, part: string): Vec[][] =>
      f.marks
        .filter((m) => m.key.includes("/embryo/") && m.key.endsWith(`/${part}`))
        .flatMap(outlines);
    // The area a part is drawn over, and how long a stroked one runs.
    const areaOf = (f: Frame, part: string): number =>
      of(f, part).reduce(
        (sum, o) =>
          sum +
          Math.abs(
            o.reduce((a, p, i) => {
              const q = o[(i + 1) % o.length]!;
              return a + p[0] * q[1] - q[0] * p[1];
            }, 0) / 2,
          ),
        0,
      );
    const lengthOf = (f: Frame, part: string): number =>
      of(f, part).reduce(
        (sum, o) =>
          sum +
          o
            .slice(1)
            .reduce(
              (a, q, i) => a + Math.hypot(q[0] - o[i]![0], q[1] - o[i]![1]),
              0,
            ),
        0,
      );
    const body = (f: Frame): number => areaOf(f, "trunk");
    // No part of the embryo grows smaller as it grows, each measured on
    // its own outline, though the wing lies over the head: the head, the
    // eye, the beak, the neck, the wing, the thigh, the shank and the toes.
    const sizes = (f: Frame): Record<string, number> => ({
      ...Object.fromEntries(
        ["head", "eye", "beak", "lowerBeak", "neck", "wing", "thigh"].map(
          (k) => [k, areaOf(f, k)],
        ),
      ),
      shank: lengthOf(f, "shank"),
      toes: lengthOf(f, "toes"),
    });
    let grown: Record<string, number> = {};
    for (let q = 0; q <= 84; q++) {
      const f = at(day(q / 4));
      // Nothing inside lies past the membrane's inner edge: no point of the
      // yolk, its vessels or the embryo, each on its own outline.
      const [skin] = f.marks
        .filter((m) => m.key.endsWith("/fluid"))
        .flatMap(outlines);
      for (const m of f.marks.filter((m) => /\/(yolk|embryo)\//.test(m.key))) {
        for (const p of outlines(m).flat()) {
          assert.ok(
            insidePolygon(skin!, p),
            `day ${q / 4} ${m.key} at ${p.join(", ")}`,
          );
        }
      }
      // The down is drawn under the head, the eye, the beak and the wing,
      // never over them.
      const order = (k: RegExp): number[] =>
        f.marks.flatMap((m, i) => (k.test(m.key) ? [i] : []));
      const over = Math.min(
        ...order(/\/embryo\/(head|eye|beak|lowerBeak|wing)$/),
      );
      for (const i of order(/Down$/)) {
        assert.ok(i < over, `day ${q / 4} ${f.marks[i]!.key}`);
      }
      if (q < 8) {
        continue;
      }
      const now = sizes(f);
      for (const [k, v] of Object.entries(now)) {
        assert.ok(
          v >= (grown[k] ?? 0) - 1e-9,
          `day ${q / 4} ${k} ${v} < ${grown[k]}`,
        );
      }
      grown = now;
    }
    const days = [0, 1, 2, 3, 5, 8, 10, 12, 14, 16, 18, 19, 19.9, 20, 21];
    let [embryo, air, yolk] = [0, 0, Infinity];
    const first = at(0);
    for (const d of days) {
      const f = at(day(d));
      assert.deepEqual(errors(f), [], `day ${d}`);
      for (const k of ["shell", "membrane", "airCell"]) {
        assert.ok(keys(f).has(k), `day ${d} ${k}`);
      }
      // The white is taken in, under the embryo from the fifteenth day.
      assert.equal(keys(f).has("white"), d < 15, `day ${d} white`);
      // Each part where the sources put it in the 21 days.
      assert.equal(keys(f).has("germinalDisc"), d < 2.5, `day ${d} disc`);
      assert.equal(keys(f).has("chalazae"), d < 5, `day ${d} chalazae`);
      assert.equal(keys(f).has("embryo"), d >= 2, `day ${d} embryo`);
      assert.equal(
        keys(f).has("vessels"),
        d >= 2 && d < 20,
        `day ${d} vessels`,
      );
      assert.equal(keys(f).has("yolk"), d < 20, `day ${d} yolk`);
      // The embryo only grows, its body drawn larger by the day, the air
      // cell too, and the yolk is used.
      assert.ok(body(f) >= embryo, `day ${d} embryo`);
      // The air cell grows as the egg loses water, to the nineteenth day.
      assert.ok(
        d <= 19 ? area(f, "airCell") > air : area(f, "airCell") >= air,
        `day ${d} air cell`,
      );
      assert.ok(area(f, "yolk") <= yolk + 1e-9, `day ${d} yolk`);
      [embryo, air, yolk] = [body(f), area(f, "airCell"), area(f, "yolk")];
      // Framed on the egg, the same box every day, everything inside it.
      assert.deepEqual(boxOf(f, "shell"), boxOf(first, "shell"));
      const shell = boxOf(f, "shell");
      const all = boxOf(f);
      assert.ok(
        all.x0 >= shell.x0 - 1e-6 &&
          all.x1 <= shell.x1 + 1e-6 &&
          all.y0 >= shell.y0 - 1e-6 &&
          all.y1 <= shell.y1 + 1e-6,
        `day ${d}`,
      );
    }
    // Each label's end on what it names and in sight, every half day:
    // the part's own fill is the top one there, or its line runs by it.
    const lineOf = (f: Frame, k: RegExp, p: Vec, by: number): boolean =>
      f.marks
        .filter((m) => k.test(m.key))
        .flatMap(outlines)
        .some((o) => o.slice(1).some((q, i) => nearSegment(o[i]!, q, p, by)));
    const topAt = (f: Frame, p: Vec): string =>
      f.marks
        .filter((m) => m.fill !== null)
        .findLast((m) => outlines(m).some((o) => insidePolygon(o, p)))?.key ??
      "";
    const tops: Record<string, RegExp> = {
      shell: /\/shell$/,
      airCell: /\/airCell$/,
      white: /\/white$/,
      yolk: /\/yolk\/ball$/,
      germinalDisc: /\/germinalDisc$/,
      embryo: /\/embryo\//,
    };
    const lines: Record<string, RegExp> = {
      membrane: /\/airCell$/,
      chalazae: /\/chalazae$/,
      vessels: /\/vessels\/web$/,
    };
    for (let h = 0; h <= 42; h++) {
      const f = at(day(h / 2));
      const egg = boxOf(f, "shell");
      const by = 0.006 * (egg.x1 - egg.x0);
      const shown = Object.keys(f.nodes.get("n")!.anchors).filter(
        (k) => k in tops || k in lines,
      );
      for (const k of [
        "shell",
        "membrane",
        "airCell",
        ...(h < 30 ? ["white"] : []),
        ...(h < 40 ? ["yolk"] : []),
        ...(h >= 4 && h < 40
          ? ["vessels", "embryo"]
          : h >= 40
            ? ["embryo"]
            : []),
      ]) {
        assert.ok(shown.includes(k), `day ${h / 2} ${k}`);
      }
      for (const k of shown) {
        const p = anchor(f, k);
        const top = topAt(f, p);
        const says = `day ${h / 2} ${k} at ${top}`;
        if (k in lines) {
          assert.ok(lineOf(f, lines[k]!, p, by), says);
        } else {
          assert.match(top, tops[k]!, says);
        }
      }
    }
    // Grown, it fills most of the egg.
    const width = (part: string): number => {
      const b = boxOf(at(1), part);
      return b.x1 - b.x0;
    };
    // Grown, it fills most of the egg's length short of the air cell.
    const room = width("membrane") - width("airCell");
    assert.ok(width("embryo") > 0.8 * room, `${width("embryo") / room}`);
    assert.deepEqual(errors(at(0.5, "mallard")), []);
    for (const [props, prop, why] of [
      [
        { asset: "chicken", incubation: 0.5 },
        "incubation",
        /give "stage": "egg"/,
      ],
      [
        { asset: "chicken", stage: "chick", incubation: 0.5 },
        "incubation",
        /past its egg/,
      ],
      [
        { asset: "american_robin", stage: "egg", incubation: 0.5 },
        "stage",
        /young are not drawn/,
      ],
    ] as [Record<string, unknown>, string, RegExp][]) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, e.join(" "));
      assert.match(e[0]!, new RegExp(`prop "${prop}": `));
      assert.match(e[0]!, why);
    }
  });

  void test("lay is refused off the ground, facing you, and before a bird is grown", () => {
    for (const [props, why] of [
      [{ asset: "chicken", lay: 0.5, pose: "fly" }, /standing or sitting/],
      [{ asset: "american_robin", lay: 0.5 }, /eggs are not drawn/],
      [{ asset: "mallard", lay: 0.5 }, /a male lays no eggs/],
      [{ asset: "chicken", lay: 0.5, face: "front" }, /"face": "side"/],
      [{ asset: "chicken", lay: 0.5, stage: "chick" }, /grown bird/],
    ] as [Record<string, unknown>, RegExp][]) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, e.join(" "));
      assert.match(e[0]!, /prop "lay": /);
      assert.match(e[0]!, why);
    }
  });

  void test("feed hands a worm down into each nestling's mouth in turn, which then shuts", async () => {
    const at = async (feed: number): Promise<Frame> =>
      drawn({ asset: "american_robin", nest: true, feed });
    const worms = (f: Frame): number =>
      f.marks.filter((m) => m.key.includes("/food/")).length;
    const mouth = (f: Frame, young: string): Box =>
      f.marks
        .filter(
          (m) =>
            m.key.includes(`/chick/${young}/`) && /lining|inside/.test(m.key),
        )
        .map(markBox)
        .reduce(union);
    const high = (f: Frame, young: string): number => {
      const b = mouth(f, young);
      return b.y1 - b.y0;
    };
    const YOUNG = ["1", "2", "3"];
    const begging = await at(0);
    assert.deepEqual(errors(begging), []);
    assert.equal(worms(begging), 3);
    const open = YOUNG.map((g) => high(begging, g));
    for (const fed of [1, 2, 3]) {
      const f = await at(fed);
      assert.equal(worms(f), 3 - fed);
      for (const [i, g] of YOUNG.entries()) {
        // The fed shut their beaks; the rest gape as they did.
        const now = high(f, g);
        assert.ok(
          i < fed ? now < 0.5 * open[i]! : Math.abs(now - open[i]!) < 1e-9,
          `${g} after ${fed}`,
        );
      }
      // As the worm goes in, the mouth it goes into holds the beak's tip.
      const giving = await at(fed - 0.5);
      const tip = giving.nodes.get("n")!.anchors.beak!;
      const into = mouth(giving, YOUNG[fed - 1]!);
      assert.ok(
        tip[0] >= into.x0 - 0.08 &&
          tip[0] <= into.x1 + 0.08 &&
          tip[1] >= into.y0 - 0.08 &&
          tip[1] <= into.y1 + 0.08,
        `${fed}`,
      );
    }
    // Brightest inside: the parent answers to the open mouth, so it
    // outshines its own rims and the skin round it, and goes with it shut.
    const bright = (f: Frame, part: string): number => {
      const [r, g, b] = f.marks.find(
        (m) => m.key.includes("/chick/1/") && m.key.endsWith(`/${part}`),
      )!.fill!;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const inside = bright(begging, "inside");
    for (const part of ["lining", "beakUpper", "beakLower", "skull"]) {
      assert.ok(inside > bright(begging, part) + 0.04, part);
    }
    const shut = (await at(1)).marks.map((m) => m.key);
    assert.ok(!shut.some((k) => /\/chick\/1\/.*inside$/.test(k)));
    // Nothing of it but at the nest, and the box the same throughout.
    const plain = keys(await drawn({ asset: "american_robin" }));
    for (const k of NESTED) {
      assert.ok(!plain.has(k), k);
    }
    const box = begging.nodes.get("n")!.box;
    for (const feed of [0.3, 0.5, 1.5, 3]) {
      assert.deepEqual((await at(feed)).nodes.get("n")!.box, box);
    }
  });

  void test("a nestling keeps its key paths through a feeding, and every gape is an open mouth", async () => {
    const at = (feed: number): Promise<Frame> =>
      drawn({ asset: "american_robin", nest: true, feed });
    // Which young a primitive belongs to, told by where its neck stands
    // in the nest rather than by its key.
    const youngs = (f: Frame): Map<string, number> => {
      const necks = f.marks
        .filter((m) => m.key.endsWith("/chickNeck"))
        // All lean toward the parent, so a neck's far side is its foot.
        .map((m) => ({
          under: m.key.slice(0, -"chickNeck".length),
          x: markBox(m).x1,
        }))
        .toSorted((a, b) => a.x - b.x);
      assert.equal(necks.length, 3);
      return new Map(
        f.marks.flatMap((m) => {
          const i = necks.findIndex((n) => m.key.startsWith(n.under));
          return i < 0 ? [] : [[m.key, i] as const];
        }),
      );
    };
    const wide = (f: Frame, i: number): number => {
      const own = youngs(f);
      const b = f.marks
        .filter((m) => own.get(m.key) === i && /lining|inside/.test(m.key))
        .map(markBox)
        .reduce(union);
      return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    };
    const rest = await at(0);
    const begging = [0, 1, 2].map((i) => wide(rest, i));
    const owner = new Map<string, number>();
    const pathOf = new Map<string, string>();
    for (let step = 0; step <= 60; step++) {
      const feed = step / 20;
      const f = await at(feed);
      const own = youngs(f);
      for (const [key, i] of own) {
        assert.equal(owner.get(key) ?? i, i, `${key} at ${feed}`);
        owner.set(key, i);
        // And a piece of it keeps its path, a mouth one open and one shut.
        const state = /\/(gape|shutBeak)\//.exec(key)?.[1] ?? "";
        const piece = `${i} ${state} ${key.split("/").at(-1)}`;
        assert.equal(pathOf.get(piece) ?? key, key, `${piece} at ${feed}`);
        pathOf.set(piece, key);
      }
      // Each draws the same pieces as the others, whoever's turn it is.
      for (const i of [0, 1, 2]) {
        const pieces = [...own]
          .filter(([, k]) => k === i)
          .map(([k]) => k.split("/").at(-1));
        for (const piece of [
          "chickNeck",
          "skull",
          "lid",
          "lining",
          "beakUpper",
          "beakLower",
        ]) {
          assert.equal(pieces.filter((k) => k === piece).length, 1, piece);
        }
      }
      const open = new Set(
        f.marks
          .filter((m) => m.key.split("/").includes("gape"))
          .map((m) => own.get(m.key)),
      );
      // Not the parent's, whose own beak opens as it gives.
      assert.ok(!open.has(undefined), `${feed}`);
      for (const i of [0, 1, 2]) {
        if (open.has(i)) {
          assert.ok(wide(f, i) > 0.5 * begging[i]!, `${i} at ${feed}`);
        } else {
          assert.ok(feed > i + 0.75, `${i} at ${feed}`);
        }
      }
    }
  });

  void test("a label to the gape ends on an open mouth, or is refused once all are fed", async () => {
    const at = async (
      feed: number,
      names: readonly string[],
    ): Promise<Frame> => {
      const scene: Scene = {
        name: "t",
        nodes: [
          {
            id: "n",
            use: "Avian",
            props: { asset: "american_robin", nest: true, feed },
          },
          {
            id: "l",
            use: "Callouts",
            props: { labels: names.map((k) => ({ to: `n.${k}`, text: k })) },
          },
        ],
        params: {},
        camera: {},
      };
      const draw = (): Frame =>
        evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
      await draw().pending;
      return draw();
    };
    for (const feed of [0, 0.5, 1, 1.5, 2, 2.5]) {
      const f = await at(feed, ["gape", "chick"]);
      assert.deepEqual(f.issues.map(formatIssue), [], `${feed}`);
    }
    const fed = errors(await at(3, ["gape"]));
    assert.equal(fed.length, 1, fed.join(" "));
    assert.match(fed[0]!, /"n\.gape" is not drawn now: all three nestlings/);
    const eaten = errors(await at(3, ["food"]));
    assert.equal(eaten.length, 1, eaten.join(" "));
    assert.match(eaten[0]!, /the last worm is swallowed/);
    assert.deepEqual(errors(await at(3, ["chick"])), []);
    // A bird's own gape is its open beak's, away from a nest.
    const own = await drawn({ asset: "rock_pigeon", mouth: 1 });
    assert.ok(keys(own).has("gape"));
    assert.equal(own.nodes.get("n")!.absent?.("gape"), undefined);
    assert.match(
      (await drawn({ asset: "rock_pigeon" })).nodes.get("n")!.absent!("gape")!,
      /"mouth"/,
    );
  });

  void test("nest is refused a bird with no nestlings, and one whose chicks feed themselves", () => {
    for (const [props, prop, why] of [
      [{ asset: "bald_eagle", nest: true }, "nest", /nestlings are not drawn/],
      [{ asset: "chicken", nest: true }, "nest", /find their own food/],
      [{ asset: "american_robin", feed: 1 }, "feed", /"nest": true/],
      [
        { asset: "american_robin", nest: true, pose: "fly" },
        "pose",
        /stands beside it/,
      ],
      [
        { asset: "american_robin", nest: true, face: "front" },
        "face",
        /in profile/,
      ],
    ] as [Record<string, unknown>, string, RegExp][]) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, e.join(" "));
      assert.ok(e[0]!.includes(`prop "${prop}": `), e[0]);
      assert.match(e[0]!, why);
    }
  });

  void test("feathers is refused where a wing has no such feathers to tell apart", () => {
    for (const [props, why] of [
      [{ ...PENGUIN, feathers: true }, /flipper/],
      [{ asset: "common_ostrich", feathers: true }, /plumes/],
      [{ asset: "chicken", feathers: true, stage: "chick" }, /grown bird/],
    ] as [Record<string, unknown>, RegExp][]) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, e.join(" "));
      assert.match(e[0]!, /prop "feathers": /);
      assert.match(e[0]!, why);
    }
  });

  void test("each mood changes the body as a bird's does, and a number given wins", () => {
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    const calm = draw(WADER);
    const alert = draw({ ...WADER, mood: "alert" });
    const stalking = draw({ ...WADER, mood: "stalking" });
    const display = draw({ ...WADER, mood: "display" });
    assert.ok(y(alert, "head") > y(calm, "head") + 0.2);
    assert.ok(y(stalking, "head") < y(calm, "head") - 0.2);
    assert.ok(anchor(stalking, "beak")[0] > anchor(calm, "beak")[0]);
    // Display throws the head back and the beak up and open.
    assert.ok(y(display, "beak") > y(display, "eye") + 0.1);
    for (const f of [alert, stalking, display]) {
      assert.deepEqual(f.nodes.get("n")!.box, calm.nodes.get("n")!.box);
    }
    // The penguin's box holds too, through its waddle.
    const box = draw(PENGUIN).nodes.get("n")!.box;
    for (const props of [{ mood: "display" }, { stride: 0.5 }]) {
      assert.deepEqual(draw({ ...PENGUIN, ...props }).nodes.get("n")!.box, box);
    }
    assert.equal(
      drawing(draw({ ...WADER, mood: "alert", neck: 0, head: 0 })),
      drawing(calm),
    );
    assert.equal(
      drawing(
        draw({
          ...WADER,
          mood: "display",
          neck: 0,
          head: 0,
          wings: 0,
          mouth: 0,
        }),
      ),
      drawing(calm),
    );
    assert.equal(
      drawing(draw({ ...WADER, mood: "stalking", head: 0, crouch: 0 })),
      drawing(calm),
    );
  });

  void test("its open wings reach as far as its wingspan says", () => {
    // Wingspan over length, bill to tail, for the birds that cite both.
    for (const [name, span] of [
      ["great_blue_heron", 1.61],
      ["american_flamingo", 1.15],
      ["white_stork", 1.72],
      ["peregrine_falcon", 2.11],
      ["bald_eagle", 2.35],
      ["mallard", 1.56],
    ] as const) {
      const fly = draw({ asset: name, pose: "fly", retract: false, flap: 0 });
      const length = anchor(fly, "beak")[0] - anchor(fly, "tail")[0];
      const wing = boxOf(fly, "wing");
      const reach = Math.max(wing.x1 - wing.x0, wing.y1 - wing.y0);
      // Half the span less the body's half-breadth, give or take the
      // wing's own breadth across the box.
      assert.ok(
        reach > 0.42 * span * length && reach < 0.62 * span * length,
        `${name} ${reach / length}`,
      );
      // Folded, it is the wing it was.
      const folded = boxOf(draw({ asset: name }), "wing");
      const unspanned = boxOf(
        draw({ ...build(name), span: undefined }),
        "wing",
      );
      assert.deepEqual(folded, unspanned, name);
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "angry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "angry".*an Avian's moods are calm, alert, stalking, display/,
    );
    [e] = errors(draw({ mood: "alrt" }));
    assert.match(e!, /did you mean "alert"/);
    [e] = errors(draw({ pose: "toboggan" }));
    assert.match(
      e!,
      /prop "pose": "toboggan" is a penguin sliding on its belly, pushed by its feet: give "flippers": true, or another pose/,
    );
    // A bird swims under water where it dives, and of those drawn only the
    // penguins do: a mallard dabbles, a white pelican fishes from the
    // surface, and a mute swan reaches down with its neck.
    for (const name of ["mallard", "mute_swan", "american_white_pelican"]) {
      [e] = errors(draw({ ...build(name), pose: "swim" }));
      assert.match(
        e!,
        /prop "pose": "swim" draws a bird that dives and swims under water.*give "flippers": true for one that dives, or another pose/,
        name,
      );
    }
    [e] = errors(draw({ ...PENGUIN, pose: "fly" }));
    assert.match(
      e!,
      /prop "pose": flippers are stiff wings that fly underwater and never lift a bird into the air: give "pose": "swim"/,
    );
    [e] = errors(draw({ ...PENGUIN, span: 1.5 }));
    assert.match(
      e!,
      /prop "span": "span" is how far wings open in flight, and flippers never open: leave it out/,
    );
    [e] = errors(draw({ retract: true }));
    assert.match(
      e!,
      /prop "retract": "retract" draws a long neck back into the shoulders in flight: give "proportions": \{"neck": …\} above 1 too/,
    );
    [e] = errors(draw({ pose: "fly", stride: 1 }));
    assert.match(
      e!,
      /prop "stride": "stride" counts steps on the ground, and a bird in the pose "fly" is off its feet: give "pose": "perch", or count wingbeats with "flap"/,
    );
    [e] = errors(draw({ ...WADER, pose: "rest", stride: 1 }));
    assert.match(
      e!,
      /prop "stride": "stride" counts steps on the ground, and a bird resting on one leg takes none: give "pose": "perch"$/,
    );
  });

  void test("its anchors sit on the near side, where they are drawn", () => {
    for (const asset of [...PENGUINS, ...WADERS]) {
      const wader = WADERS.includes(asset);
      for (const facing of ["right", "left"]) {
        for (const props of [{}, { stride: 0.5 }, { mood: "alert" }]) {
          const f = draw({ asset, facing, ...props });
          const what = `${asset} ${facing} ${JSON.stringify(props)}`;
          assert.deepEqual(errors(f), [], what);
          assert.ok(within(f, "eye", anchor(f, "eye")), what);
          assert.ok(within(f, "wing", anchor(f, "wing")), what);
          // The feet stand where a foot is down: the near one, or the
          // far one while the near one steps.
          assert.ok(
            ["leg", "legFar"].some((l) =>
              within(f, l, anchor(f, "feet"), 0.05),
            ),
            what,
          );
          assert.ok(Math.abs(anchor(f, "feet")[1] - boxOf(f).y0) < 0.08, what);
          if (wader) {
            assert.ok(within(f, "neck", anchor(f, "neck"), 0.01), what);
          } else {
            assert.equal(anchor(f, "neck"), undefined, what);
          }
        }
      }
    }
  });

  void test("facing left mirrors it", () => {
    for (const build of [PENGUIN, WADER]) {
      for (const props of [{}, { stride: 0.5 }]) {
        const r = draw({ ...build, ...props }).nodes.get("n")!;
        const l = draw({ ...build, ...props, facing: "left" }).nodes.get("n")!;
        for (const name of ["beak", "eye", "head", "wing", "tail", "feet"]) {
          const p = r.anchors[name]!;
          assert.ok(Math.abs(l.anchors[name]![0] + p[0]) < 1e-9, name);
          assert.ok(Math.abs(l.anchors[name]![1] - p[1]) < 1e-9, name);
        }
      }
    }
  });

  void test("its species round-trip: pinned, drawn by Avian, and the node's props over the build", async () => {
    for (const name of [...PENGUINS, ...WADERS]) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Avian");
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      const penguin = PENGUINS.includes(name);
      const poses = penguin
        ? ["perch", "peck", "swim", "rest", "toboggan"]
        : ["perch", "peck", "fly", "rest"];
      for (const pose of poses) {
        for (const mood of ["calm", "alert", "stalking", "display"]) {
          const f = await drawn({ asset: name, pose, mood, flap: 0.3 });
          assert.deepEqual(errors(f), [], `${name} ${pose} ${mood}`);
        }
      }
      // What the species says it has, it draws: at rest, but for the
      // parts of a wing drawn only feather by feather, with its bones.
      const k = keys(await drawn({ asset: name }));
      const whole = keys(
        await drawn({ asset: name, pose: "fly", feathers: true, bones: true }),
      );
      const laying = keys(await drawn({ asset: name, lay: 0.5 }));
      // The lens of air, only for a bird that flies, as it flaps.
      const lifted = PENGUINS.includes(name)
        ? new Set<string>()
        : keys(await drawn({ asset: name, pose: "fly", flap: 1.5, lift: 0.5 }));
      for (const p of s.parts) {
        assert.ok(
          k.has(p.key) ||
            (FEATHERED.includes(p.key) && whole.has(p.key)) ||
            (LAYING.includes(p.key) && laying.has(p.key)) ||
            ((LIFT_PARTS as readonly string[]).includes(p.key) &&
              lifted.has(p.key)),
          `${name}.${p.key}`,
        );
      }
    }
    const heron = (JSON.parse(text("great_blue_heron")) as Asset<SpeciesBody>)
      .body.build;
    const longer = await drawn({
      asset: "great_blue_heron",
      proportions: { neck: 20 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(heron, { proportions: { neck: 20 } })).marks,
    );
    // A build holds what the bird is, never what it does.
    for (const k of ["mood", "stride", "crouch", "pose", "flap", "facing"]) {
      assert.ok(!BUILD_PROPS.Avian!.includes(k), k);
    }
  });
});

void suite("Avian's wings in flight, their lines kept inside them", () => {
  void test("the bar across the coverts and the primaries' line lie within the wing, at every spread", async () => {
    for (const asset of [
      "bald_eagle",
      "peregrine_falcon",
      "mallard",
      "american_robin",
    ]) {
      for (const wings of [0.2, 0.6, 1]) {
        const f = await drawn({ asset, pose: "fly", wings });
        const wing = markBox(
          f.marks.find((m) => /\/wing\/shape$/.test(m.key))!,
        );
        const pad = 0.01 * (wing.x1 - wing.x0);
        for (const m of f.marks.filter((m) => /\/wing\/bar\d$/.test(m.key))) {
          const b = markBox(m);
          const says = `${asset} ${wings} ${m.key}`;
          assert.ok(m.clip !== undefined, says);
          assert.ok(
            b.x0 >= wing.x0 - pad &&
              b.x1 <= wing.x1 + pad &&
              b.y0 >= wing.y0 - pad &&
              b.y1 <= wing.y1 + pad,
            says,
          );
        }
      }
    }
  });
});

void suite("Avian's running birds", () => {
  const ostrich = (p: Record<string, unknown> = {}) =>
    drawn({ asset: "common_ostrich", ...p });

  void test("its species keeps the contract and names what it draws", async () => {
    const t = text("common_ostrich");
    const s = JSON.parse(t) as Asset<SpeciesBody>;
    assert.equal(encodeAsset(s), t);
    assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), []);
    const k = keys(await ostrich());
    for (const p of s.parts) {
      assert.ok(k.has(p.key), p.key);
    }
    assert.ok(s.parts.some((p) => p.name === "two-toed foot"));
    for (const pose of ["perch", "peck", "run", "lie"]) {
      for (const mood of ["calm", "alert", "display"]) {
        assert.deepEqual(errors(await ostrich({ pose, mood })), [], pose);
      }
    }
  });

  void test("it runs through strides with both feet off the ground between steps", async () => {
    const low = async (stride: number): Promise<number> => {
      const f = await ostrich({ pose: "run", stride });
      return Math.min(boxOf(f, "leg").y0, boxOf(f, "legFar").y0);
    };
    const lows = [];
    for (let i = 0; i < 20; i++) {
      lows.push(await low(i / 20));
    }
    const ground = boxOf(await ostrich(), "leg").y0;
    const aloft = lows.filter((y) => y > ground + 0.02).length;
    assert.ok(aloft > 0 && aloft < 14, `${aloft}`);
    assert.ok(Math.min(...lows) > ground - 0.06, `${Math.min(...lows)}`);
    // Two strides a count of both legs, at rest again, to a millionth.
    const { marks } = await ostrich({ pose: "run", stride: 2 });
    assert.equal(
      drawingDigest(marks),
      drawingDigest((await ostrich({ pose: "run" })).marks),
    );
  });

  void test("lying down, it lays its neck along the ground", async () => {
    const up = anchor(await ostrich(), "head")[1];
    const down = anchor(await ostrich({ pose: "lie" }), "head")[1];
    assert.ok(down < up - 1, `${up} ${down}`);
  });

  void test("refuses in words what running legs never do", () => {
    const b = build("common_ostrich");
    for (const [props, says] of [
      [{ ...b, pose: "fly" }, /never flies/],
      [{ ...b, pose: "swim" }, /never swims/],
      [{ ...b, pose: "rest" }, /give "pose": "lie"/],
      [{ pose: "run" }, /give "legs": "running" or "long"/],
      [{ plumage: { thigh: "#caa" } }, /running legs' bare thighs/],
    ] as const) {
      const said = errors(draw(props));
      assert.equal(said.length, 1, JSON.stringify(said));
      assert.match(said[0]!, says);
    }
  });

  // Feathers that knit into no vane make no wing that flies, on any legs:
  // a dodo walked, so the search never files it under flight.
  void test("refuses flight to a bird of loose feathers", () => {
    const b = build("dodo");
    for (const [props, says] of [
      [
        { ...b, pose: "fly" },
        /prop "pose": loose feathers .* never lifts a bird/,
      ],
      [{ ...b, span: 1.4 }, /prop "span": loose feathers .*leave "span" out/],
    ] as const) {
      const said = errors(draw(props));
      assert.equal(said.length, 1, JSON.stringify(said));
      assert.match(said[0]!, says);
    }
    assert.deepEqual(errors(draw({ ...b, pose: "perch", flap: 2 })), []);
  });
});
