import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { AVIAN_POSES as BIRD_POSES } from "../src/avian.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";

import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Scene["params"] = {}): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, node: string, part: string): Mark[] {
  return f.marks.filter(
    (m) => m.node === node && m.key.split("/").includes(part),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

function middle(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

const bird = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "b",
  use: "Bird",
  props,
});

const rodent = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "m",
  use: "Rodent",
  props,
});

// Bird and Rodent are retired names, aliases of Avian and Quadruped
// (aliases.ts): these check they still behave as they always did.
const BIRD_KINDS = ["songbird", "owl", "hawk"];
const RODENT_POSES = ["stand", "sit", "run"];

void suite("Bird, kept as an alias", () => {
  void test("draws its named parts in its own colors, in every kind", () => {
    for (const kind of BIRD_KINDS) {
      const f = run([bird({ kind, perch: true })]);
      assert.deepEqual(errors(f), [], kind);
      for (const part of [
        "head",
        "beak",
        "eye",
        "wing",
        "wingFar",
        "tail",
        "body",
        "breast",
        "leg",
        "perch",
      ]) {
        assert.ok(marksOf(f, "b", part).length > 0, `${kind} ${part}`);
      }
      assert.ok(
        f.marks.every((m) => m.trueColor === true),
        kind,
      );
    }
  });

  void test("an owl looks out of the picture with both eyes and a disc", () => {
    const f = run([bird({ kind: "owl" })]);
    assert.ok(marksOf(f, "b", "disc").length > 0);
    assert.ok(marksOf(f, "b", "eyeL").length > 0);
    assert.equal(marksOf(run([bird()]), "b", "eyeL").length, 0);
  });

  void test("keeps its box in every pose, its feet on the ground", () => {
    for (const kind of BIRD_KINDS) {
      const boxes = BIRD_POSES.map((pose) => {
        const f = run([bird({ kind, pose })]);
        assert.deepEqual(errors(f), [], `${kind} ${pose}`);
        return f.nodes.get("b")!.box;
      });
      assert.ok(
        boxes.every((b) => JSON.stringify(b) === JSON.stringify(boxes[0])),
      );
      // Perched, its toes rest on the bottom of the box.
      const f = run([bird({ kind })]);
      const toes = boxOf(marksOf(f, "b", "leg"));
      assert.ok(
        Math.abs(toes.y0 - boxes[0]!.y0) < 0.12,
        `${kind} ${toes.y0} ${boxes[0]!.y0}`,
      );
    }
  });

  void test("wings raise the wing, and each wingbeat comes back to rest", () => {
    const wing = (props: Record<string, unknown>) =>
      boxOf(marksOf(run([bird(props)]), "b", "wing"));
    assert.ok(wing({ wings: 1 }).y1 > wing({ wings: 0 }).y1 + 0.4);
    // In flight, a beat swings up and then down about the glide.
    const glide = wing({ pose: "fly" }).y1;
    const up = wing({ pose: "fly", flap: 0.25 }).y1;
    const down = wing({ pose: "fly", flap: 0.75 }).y1;
    assert.ok(up > glide + 0.1 && down < glide - 0.4, `${up} ${glide} ${down}`);
    // A whole number of beats ends where it began, perched or flying.
    for (const pose of ["fly", "perch"]) {
      assert.deepEqual(wing({ pose, flap: 2 }), wing({ pose }), pose);
      assert.ok(
        Math.abs(wing({ pose, flap: 1e-6 }).y1 - wing({ pose }).y1) < 1e-4,
      );
    }
    // Perched, the folded wing opens and lifts mid-beat.
    assert.ok(wing({ flap: 0.5 }).y1 > wing({}).y1 + 0.4);
  });

  void test("beak opens the gape, eyes shut the eye, neck lifts the head", () => {
    assert.equal(marksOf(run([bird()]), "b", "gape").length, 0);
    assert.equal(marksOf(run([bird({ beak: 1 })]), "b", "gape").length, 1);
    const eye = (eyes: number) =>
      boxOf(marksOf(run([bird({ eyes })]), "b", "eye"));
    const open = eye(1);
    const shut = eye(0);
    assert.ok(shut.y1 - shut.y0 < (open.y1 - open.y0) / 4);
    const head = (neck: number) =>
      run([bird({ kind: "owl", neck })]).nodes.get("b")!.anchors.head!;
    assert.ok(head(1)[1] > head(0)[1] + 0.2);
  });

  void test("facing left mirrors its anchors and keeps its box about them", () => {
    const right = run([bird({ kind: "hawk" })]).nodes.get("b")!;
    const left = run([bird({ kind: "hawk", facing: "left" })]).nodes.get("b")!;
    assert.ok(Math.abs(left.anchors.beak![0] + right.anchors.beak![0]) < 1e-9);
    assert.ok(right.anchors.beak![0] > 0);
    assert.ok(Math.abs(left.box.x0 + right.box.x1) < 1e-9);
  });

  void test("prey riding its gullet sets off before the beak and ends in the belly", () => {
    const at = (s: number) => {
      const f = run(
        [
          bird({ kind: "owl" }),
          {
            id: "m",
            use: "Rodent",
            props: {},
            place: [
              { along: "b.gullet", param: "s", orient: true },
              { scale: 0.4 },
            ],
          },
        ],
        { s: { value: s, min: 0, max: 1 } },
      );
      assert.deepEqual(errors(f), []);
      return { f, m: middle(f.nodes.get("m")!.box) };
    };
    const start = at(0);
    const info = start.f.nodes.get("b")!;
    // Held out to the side, clear of the head.
    assert.ok(start.m[0] > info.anchors.mouth![0] + 0.3);
    const end = at(1);
    const belly = end.f.nodes.get("b")!.anchors.belly!;
    assert.ok(Math.hypot(end.m[0] - belly[0], end.m[1] - belly[1]) < 0.3);
  });

  void test("an unknown kind or pose names the ones there are", () => {
    assert.deepEqual(errors(run([bird({ kind: "owel" })])), [
      `node "b": prop "kind": there is no bird "owel" (did you mean "owl"?); a Bird's kinds are songbird, owl, hawk`,
    ]);
    assert.deepEqual(errors(run([bird({ pose: "flyy" })])), [
      `node "b": prop "pose": there is no pose "flyy" (did you mean "fly"?); a Bird's poses are perch, peck, fly, swim, rest, toboggan`,
    ]);
  });

  void test("takes a plumage by name, or any color for its back", () => {
    const back = (color: string) =>
      marksOf(run([bird({ color })]), "b", "body")[0]!.fill;
    assert.deepEqual(back("#336699"), [0x33 / 255, 0x66 / 255, 0x99 / 255, 1]);
    assert.notDeepEqual(back("cardinal"), back("crow"));
  });
});

void suite("Rodent, kept as an alias", () => {
  void test("draws its named parts in its own colors, in every pose", () => {
    for (const kind of ["mouse", "rat"]) {
      for (const pose of RODENT_POSES) {
        const f = run([rodent({ kind, pose })]);
        assert.deepEqual(errors(f), [], `${kind} ${pose}`);
        for (const part of [
          "head",
          "ear",
          "eye",
          "nose",
          "whiskers",
          "body",
          "belly",
          "tail",
          "legFront",
          "legBack",
        ]) {
          assert.ok(
            marksOf(f, "m", part).length > 0,
            `${kind} ${pose} ${part}`,
          );
        }
        assert.ok(f.marks.every((m) => m.trueColor === true));
        // A kind's box is the same in every pose; a rat's, longer of
        // tail and snout, holds more than a mouse's (#194).
        assert.deepEqual(
          f.nodes.get("m")!.box,
          run([rodent({ kind })]).nodes.get("m")!.box,
        );
      }
    }
  });

  void test("its head leads along +x, so a rider goes head first", () => {
    const info = run([rodent()]).nodes.get("m")!;
    assert.ok(info.anchors.nose![0] > info.anchors.rump![0] + 0.8);
    assert.ok(info.anchors.tail![0] < info.anchors.rump![0]);
  });

  void test("a rat has a longer snout and tail and smaller ears than a mouse", () => {
    const mouse = run([rodent()]).nodes.get("m")!;
    const rat = run([rodent({ kind: "rat" })]).nodes.get("m")!;
    assert.ok(rat.anchors.nose![0] > mouse.anchors.nose![0]);
    assert.ok(rat.anchors.tail![0] < mouse.anchors.tail![0]);
    const ear = (f: Frame) => {
      const b = boxOf(marksOf(f, "m", "ear"));
      return b.x1 - b.x0;
    };
    assert.ok(ear(run([rodent({ kind: "rat" })])) < ear(run([rodent()])));
  });

  void test("sniff twitches the nose, eyes shut, tail swings up", () => {
    const nose = (sniff: number) =>
      middle(boxOf(marksOf(run([rodent({ sniff })]), "m", "nose")));
    assert.notDeepEqual(nose(0.125), nose(0));
    assert.deepEqual(nose(1), nose(0));
    const eye = (eyes: number) =>
      boxOf(marksOf(run([rodent({ eyes })]), "m", "eye"));
    assert.ok(eye(0).y1 - eye(0).y0 < (eye(1).y1 - eye(1).y0) / 3);
    const tip = (tail: number) =>
      run([rodent({ tail })]).nodes.get("m")!.anchors.tail!;
    assert.ok(tip(40)[1] > tip(0)[1] + 0.4);
  });

  void test("sitting up, it raises its forepaws off the ground", () => {
    const paw = (pose: string) =>
      run([rodent({ pose })]).nodes.get("m")!.anchors.paw!;
    assert.ok(paw("sit")[1] > paw("stand")[1] + 0.3);
  });

  void test("an unknown kind or pose names the ones there are", () => {
    assert.deepEqual(errors(run([rodent({ kind: "hamster" })])), [
      `node "m": prop "kind": there is no rodent "hamster"; a Rodent's kinds are mouse, rat`,
    ]);
    assert.deepEqual(errors(run([rodent({ pose: "sitt" })])), [
      `node "m": prop "pose": there is no pose "sitt" (did you mean "sit"?); a Rodent's poses are stand, sit, run`,
    ]);
  });
});
