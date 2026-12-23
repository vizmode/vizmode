import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { outlines } from "./drawn.ts";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { twoBone } from "../src/skeleton.ts";
import { personRig } from "../src/person.ts";
import { speechOutline } from "../src/bubble.ts";
import { pathBounds } from "../src/path.ts";
import { contains, regionOf } from "../src/region.ts";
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

function near(a: Vec, b: Vec, eps = 1e-6): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;
}

const person = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "p",
  use: "Person",
  props,
});

void suite("Person", () => {
  void test("draws its named parts, and keeps its true colors but for its label", () => {
    const f = run([person({ label: "Sam" })]);
    assert.deepEqual(errors(f), []);
    for (const part of [
      "head",
      "torso",
      "armL",
      "armR",
      "legL",
      "legR",
      "handL",
      "handR",
      "mouth",
      "eyeL",
      "browR",
    ]) {
      assert.ok(marksOf(f, "p", part).length > 0, `part ${part}`);
    }
    const label = marksOf(f, "p", "label");
    assert.ok(label.length > 0);
    assert.ok(label.every((m) => m.trueColor !== true));
    const body = f.marks.filter((m) => m.node === "p" && !label.includes(m));
    assert.ok(body.every((m) => m.trueColor === true));
  });

  void test("its anchors sit on the parts they name", () => {
    for (const props of [
      {},
      { pose: "wave", facing: "right" },
      { pose: "sit", facing: "left", age: "child" },
      { pose: "think", joints: { lean: 12 } },
    ]) {
      const f = run([person(props)]);
      const info = f.nodes.get("p")!;
      for (const side of ["L", "R"]) {
        const hand = middle(boxOf(marksOf(f, "p", `hand${side}`)));
        assert.ok(
          near(info.anchors[`hand${side}`]!, hand, 1e-6),
          `hand${side} of ${JSON.stringify(props)}`,
        );
      }
      // The top of the head along its tilt.
      const head = boxOf(marksOf(f, "p", "head"));
      assert.ok(Math.abs(info.anchors.head![1] - head.y1) < 0.1);
    }
  });

  void test("stands on the ground in every pose, in the same layout box", () => {
    const standing = run([person()]).nodes.get("p")!.box;
    for (const pose of ["stand", "wave", "sit", "walk", "hug", "cheer"]) {
      for (const facing of ["front", "right"]) {
        const f = run([person({ pose, facing })]);
        assert.deepEqual(f.nodes.get("p")!.box, standing, `${pose} ${facing}`);
        const feet = boxOf([
          ...marksOf(f, "p", "footL"),
          ...marksOf(f, "p", "footR"),
        ]);
        // The lowest shoe touches the bottom of the box, outline and all.
        assert.ok(
          Math.abs(feet.y0 - standing.y0) < 0.06,
          `${pose} ${facing}: feet at ${feet.y0}, ground ${standing.y0}`,
        );
      }
    }
  });

  void test("stands on its soles: the planted sole is on the ground, and no trouser is below it", () => {
    for (const age of [2, 8, 30, 80]) {
      for (const props of [
        { facing: "front" },
        { facing: "right" },
        { facing: "left" },
        { pose: "walk", facing: "front" },
        ...[0, 0.25, 0.5, 1, 1.5].map((stride) => ({
          pose: "walk",
          facing: "right",
          stride,
        })),
      ]) {
        const f = run([person({ age, ...props })]);
        const what = JSON.stringify({ age, ...props });
        // A shoe's lowest point along its curve, and a shin's round end.
        const low = (part: string) =>
          Math.min(
            ...marksOf(f, "p", part).map(
              (m) =>
                Math.min(
                  ...outlines(m)
                    .flat()
                    .map((q) => q[1]),
                ) - (part.startsWith("shin") ? m.width / 2 : 0),
            ),
          );
        const planted = Math.min(low("footL"), low("footR"));
        assert.ok(low("shinL") > planted && low("shinR") > planted, what);
        const ground = f.nodes.get("p")!.box.y0;
        assert.ok(
          Math.abs(planted - ground) < 0.004,
          `${what}: sole at ${planted}, ground ${ground}`,
        );
      }
    }
  });

  void test("amount carries it from standing into the pose, smoothly", () => {
    const hand = (amount: number): Vec =>
      personRig({ pose: "wave", amount }).armR.end;
    const stand = personRig({ pose: "stand" }).armR.end;
    assert.ok(near(hand(0), stand));
    const wave = personRig({ pose: "wave" }).armR.end;
    assert.ok(near(hand(1), wave));
    // Halfway is between, and above where it started.
    const half = hand(0.5);
    assert.ok(half[1] > stand[1] && half[1] < wave[1] + 1);
  });

  void test("joints add degrees: an arm turned out goes up its own side", () => {
    const base = personRig({});
    const out = personRig({ joints: { armR: 80, armL: 80 } });
    assert.ok(out.armR.end[0] > base.armR.end[0] + 0.4);
    assert.ok(out.armL.end[0] < base.armL.end[0] - 0.4);
    assert.ok(out.armR.end[1] > base.armR.end[1] + 0.4);
  });

  void test("facing left mirrors facing right", () => {
    for (const pose of ["hug", "walk", "sit", "point"]) {
      const r = personRig({ pose, facing: "right" });
      const l = personRig({ pose, facing: "left" });
      assert.ok(near(l.armL.end, [-r.armR.end[0], r.armR.end[1]], 1e-9), pose);
      assert.ok(near(l.legR.end, [-r.legL.end[0], r.legL.end[1]], 1e-9), pose);
    }
  });

  void test("a smile curves the mouth up, a frown down", () => {
    const mouth = (mood: string): Box =>
      boxOf(marksOf(run([person({ mood })]), "p", "mouth"));
    const anchor = run([person()]).nodes.get("p")!.anchors.mouth!;
    // The corners sit at the anchor's height: a smile dips below it,
    // a frown rises above it.
    assert.ok(mouth("happy").y0 < anchor[1] - 0.03);
    assert.ok(mouth("sad").y1 > anchor[1] + 0.03);
    const f = run([person({ face: { smile: 1 } })]);
    assert.deepEqual(errors(f), []);
  });

  void test("names it does not know are errors that list what it has", () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [
        { pose: "wve" },
        /prop "pose": there is no pose "wve" \(did you mean "wave"\?\); the poses are stand, wave/,
      ],
      [
        { mood: "sadd" },
        /prop "mood": there is no mood "sadd" \(did you mean "sad"\?\); the moods are neutral/,
      ],
      [
        { joints: { elbow: 10 } },
        /prop "joints.elbow": there is no joint "elbow"[^;]*; the joints are armL, elbowL/,
      ],
      [
        { face: { grin: 1 } },
        /prop "face.grin": the face has no "grin"; it takes smile, mouth, brows, raise, eyes/,
      ],
    ];
    for (const [props, message] of cases) {
      const f = run([person(props)]);
      assert.match(errors(f).join("\n"), message);
    }
  });

  void test("Callouts and Connectors reach its parts", () => {
    const f = run([
      { ...person(), place: { at: "center" } },
      {
        id: "labels",
        use: "Callouts",
        props: {
          around: "p",
          labels: [
            { to: "p.mouth", text: "mouth" },
            { to: "p.handR", text: "hand" },
            { to: "p.torso", text: "shirt" },
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
  });

  void test("kneels, crouches and lies with its body resting on the ground, never through it", () => {
    const standing = run([person()]).nodes.get("p")!.box;
    const keys = (f: Frame): string[] =>
      f.marks
        .filter((m) => m.node === "p")
        .map((m) => m.key)
        .sort();
    const stand = keys(run([person()]));
    for (const pose of ["kneel", "crouch", "lie", "ride"]) {
      for (const facing of ["front", "right", "left"]) {
        const f = run([person({ pose, facing })]);
        const what = `${pose} ${facing}`;
        assert.deepEqual(errors(f), [], what);
        assert.deepEqual(f.nodes.get("p")!.box, standing, what);
        // Same parts, so a set between poses swings them rather than
        // fading one drawing into another.
        assert.deepEqual(keys(f), stand, what);
        const body = boxOf([
          ...marksOf(f, "p", "figure").filter(
            (m) => !m.key.includes("/arm") && !m.key.includes("/hand"),
          ),
        ]);
        assert.ok(
          Math.abs(body.y0 - standing.y0) < 0.06,
          `${what}: lowest at ${body.y0}, ground ${standing.y0}`,
        );
      }
    }
    // Lying, it stretches out along the ground past its box's sides, its
    // head to the left facing right or the viewer, and to the right facing
    // left.
    for (const [facing, side] of [
      ["right", -1],
      ["front", -1],
      ["left", 1],
    ] as const) {
      const f = run([person({ pose: "lie", facing })]);
      const all = boxOf(marksOf(f, "p", "figure"));
      assert.ok(all.x1 - all.x0 > 3, facing);
      assert.ok(all.y1 - all.y0 < 1.1, facing);
      const head = middle(boxOf(marksOf(f, "p", "head")));
      assert.ok(Math.sign(head[0]) === side, facing);
    }
  });

  void test("a set between poses keeps its feet on the ground and its body out of it", () => {
    for (const [from, to] of [
      ["stand", "sit"],
      ["stand", "lie"],
      ["lie", "stand"],
      ["kneel", "crouch"],
    ]) {
      for (const t of [0.25, 0.5, 0.75]) {
        const was = { pose: from, facing: "right" };
        const now = { pose: to, facing: "right" };
        const f = evaluateScene(
          { name: "t", nodes: [person(now)], params: {}, camera: {} },
          STANDARD_COMPONENTS,
          shaper,
          {
            blend: new Map([["p", { from: was, t }]]),
          },
        );
        const ground = run([person()]).nodes.get("p")!.box.y0;
        const all = boxOf(marksOf(f, "p", "figure"));
        assert.ok(
          Math.abs(all.y0 - ground) < 0.06,
          `${from} to ${to} at ${t}: lowest at ${all.y0}, ground ${ground}`,
        );
      }
    }
  });

  void test("sits on what it is placed on: a mount's saddle facing either way, a shoulder, a seat", () => {
    for (const facing of ["right", "left"]) {
      const f = run([
        {
          id: "m",
          use: "Quadruped",
          props: { feet: "hooves", facing },
          place: [{ center: [1, -1] }, { scale: 1.4 }],
        },
        { ...person({ pose: "ride", facing }), place: { on: "m" } },
      ]);
      assert.deepEqual(errors(f), [], facing);
      const seat = f.nodes.get("p")!.anchors.seat!;
      assert.ok(near(seat, f.nodes.get("m")!.anchors.saddle!, 1e-6), facing);
      // The rider's legs over its mount, and the mount under the rider,
      // are what riding is: neither is warned of as hidden.
      assert.deepEqual(
        f.issues.filter((i) => /hidden under/.test(i.message)),
        [],
        facing,
      );
    }
    const f = run([
      { id: "adult", use: "Person", props: {}, place: { center: [0, 0] } },
      {
        ...person({ age: "child", pose: "sit", joints: { lean: -14 } }),
        place: { on: "adult.shoulderR" },
      },
      {
        id: "bench",
        use: "Box",
        props: { width: 2, height: 1 },
        place: { center: [4, -1] },
      },
      {
        id: "q",
        use: "Person",
        props: { pose: "sit" },
        place: { on: "bench" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.ok(
      near(
        f.nodes.get("p")!.anchors.seat!,
        f.nodes.get("adult")!.anchors.shoulderR!,
        1e-6,
      ),
    );
    // Turning round, a mount and its rider narrow to their edges and
    // widen facing the other way, the rider seated all the while.
    for (const t of [0.2, 0.5, 0.8]) {
      const turned = evaluateScene(
        {
          name: "t",
          nodes: [
            {
              id: "m",
              use: "Quadruped",
              props: { feet: "hooves", facing: "left" },
              place: [{ center: [1, -1] }, { scale: 1.4 }],
            },
            { ...person({ pose: "ride", facing: "left" }), place: { on: "m" } },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        {
          blend: new Map([
            ["m", { from: { feet: "hooves", facing: "right" }, t }],
            ["p", { from: { pose: "ride", facing: "right" }, t }],
          ]),
        },
      );
      assert.deepEqual(errors(turned), [], `turning at ${t}`);
      const seat = turned.nodes.get("p")!.anchors.seat!;
      const saddle = turned.nodes.get("m")!.anchors.saddle!;
      assert.ok(near(seat, saddle, 1e-6), `seated at ${t}`);
      const width = (node: string): number => {
        const b = boxOf(turned.marks.filter((m) => m.node === node));
        return b.x1 - b.x0;
      };
      assert.ok(width("m") < (t === 0.5 ? 0.6 : 3), `narrowed at ${t}`);
    }
    // On a node with no saddle, its seat goes on the middle of its top.
    assert.ok(
      near(
        f.nodes.get("q")!.anchors.seat!,
        f.nodes.get("bench")!.anchors.top!,
        1e-6,
      ),
    );
  });
});

const dog = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "d",
  use: "Dog",
  props,
});

// Dog is a retired name, an alias of Quadruped (aliases.ts): these
// check it still behaves as it always did.
void suite("Dog, kept as an alias", () => {
  void test("unease sinks it, pins its ears, tucks its tail and shows its eyes' whites", () => {
    const calm = run([dog({ unease: 0 })]);
    const afraid = run([dog({ unease: 1 })]);
    const a = (f: Frame) => f.nodes.get("d")!.anchors;
    assert.ok(a(afraid).head![1] < a(calm).head![1] - 0.25);
    assert.ok(a(afraid).tail![1] < a(calm).tail![1] - 0.5);
    assert.equal(marksOf(calm, "d", "eyeWhite").length, 0);
    assert.equal(marksOf(afraid, "d", "eyeWhite").length, 1);
    // The ear turns back: its middle moves behind the head's.
    const ear = (f: Frame) => middle(boxOf(marksOf(f, "d", "ear")))[0];
    assert.ok(ear(afraid) < ear(calm) - 0.1);
    // The layout box stays put, so a slider moving unease moves nothing else.
    assert.deepEqual(afraid.nodes.get("d")!.box, calm.nodes.get("d")!.box);
  });

  void test("a number given wins over its mood's", () => {
    const relaxed = run([dog({ mood: "relaxed" })]);
    const overridden = run([dog({ mood: "afraid", unease: 0, pant: 0.5 })]);
    assert.deepEqual(
      overridden.nodes.get("d")!.anchors,
      relaxed.nodes.get("d")!.anchors,
    );
  });

  void test("every pose stands its paws on the ground", () => {
    for (const pose of ["stand", "sit", "lie", "bow"]) {
      for (const unease of [0, 1]) {
        const f = run([dog({ pose, unease })]);
        assert.deepEqual(errors(f), []);
        const ground = f.nodes.get("d")!.box.y0;
        for (const leg of ["legFront", "legBack"]) {
          const paw = boxOf(marksOf(f, "d", `${leg}Paw`));
          assert.ok(
            Math.abs(paw.y0 - ground) < 0.05,
            `${pose} ${unease} ${leg}: ${paw.y0} vs ${ground}`,
          );
        }
      }
    }
  });

  void test("wag swings the tail and lick flicks the tongue, once each per count", () => {
    const tail = (wag: number) =>
      run([dog({ wag })]).nodes.get("d")!.anchors.tail!;
    assert.ok(!near(tail(0.25), tail(0.75), 0.2));
    assert.ok(near(tail(1), tail(0), 1e-9));
    const tongue = (lick: number) =>
      marksOf(run([dog({ mood: "alert", lick })]), "d", "lickTongue").length;
    assert.equal(tongue(0), 0);
    assert.equal(tongue(0.2), 1);
    assert.equal(tongue(0.7), 0);
  });

  void test("facing left mirrors it, anchors and all", () => {
    const r = run([dog()]).nodes.get("d")!;
    const l = run([dog({ facing: "left" })]).nodes.get("d")!;
    for (const name of ["mouth", "tail", "head"]) {
      assert.ok(
        near(
          l.anchors[name]!,
          [-r.anchors[name]![0], r.anchors[name]![1]],
          1e-9,
        ),
        name,
      );
    }
  });

  void test("keeps its true colors and answers to a lesson's part names", () => {
    const f = run([
      { ...dog(), place: { at: "center" } },
      {
        id: "labels",
        use: "Callouts",
        props: {
          around: "d",
          labels: ["ear", "eye", "mouth", "tail", "body"].map((n) => ({
            to: `d.${n}`,
            text: n,
          })),
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.ok(
      f.marks.filter((m) => m.node === "d").every((m) => m.trueColor === true),
    );
    assert.match(
      errors(run([dog({ mood: "scared" })])).join("\n"),
      /there is no mood "scared"; a Dog's moods are relaxed, happy, alert, anxious, afraid/,
    );
  });

  void test("legs reach by two-bone inverse kinematics", () => {
    const { joint, end } = twoBone([0, 0], [0.3, -0.6], 0.4, 0.4, 1);
    assert.ok(Math.abs(Math.hypot(joint[0], joint[1]) - 0.4) < 1e-9);
    assert.ok(
      Math.abs(Math.hypot(end[0] - joint[0], end[1] - joint[1]) - 0.4) < 1e-9,
    );
    assert.ok(near(end, [0.3, -0.6], 1e-9));
    // Bending forward puts the joint ahead of the line, back behind it.
    const back = twoBone([0, 0], [0.3, -0.6], 0.4, 0.4, -1).joint;
    assert.ok(joint[0] > back[0]);
    // Out of reach, the leg straightens toward the target.
    const far = twoBone([0, 0], [0, -2], 0.4, 0.4, 1);
    assert.ok(Math.abs(far.end[1] + 0.8) < 1e-5);
  });
});

void suite("Bubble", () => {
  const speaker: SceneNode = {
    id: "p",
    use: "Person",
    props: { facing: "right" },
    place: { at: "center", offset: [-2, -1] },
  };

  void test("sits above its speaker, its tail stopping just short of them", () => {
    const f = run([
      speaker,
      {
        id: "b",
        use: "Bubble",
        props: { to: "p.mouth", text: "Hello there." },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const who = f.nodes.get("p")!.box;
    const bubble = marksOf(f, "b", "bubble")[0]!;
    const box = markBox(bubble);
    assert.ok(box.y1 > who.y1 + 0.45);
    // The tail is the outline's lowest point, outside every mark of the
    // speaker but close to the head.
    const tip = lowest(bubble);
    for (const m of f.marks.filter((x) => x.node === "p")) {
      const r = regionOf(m, markBox(m));
      assert.ok(r === null || !contains(r, tip[0], tip[1]), m.key);
    }
    const head = boxOf(marksOf(f, "p", "head"));
    assert.ok(tip[1] - head.y1 < 0.2 && tip[1] > head.y1);
    // The text is inside the bubble.
    const words = boxOf(marksOf(f, "b", "text"));
    assert.ok(words.x0 > box.x0 && words.x1 < box.x1 && words.y0 > box.y0);
  });

  void test("follows its speaker", () => {
    const at = (dx: number) =>
      markBox(
        marksOf(
          run([
            { ...speaker, place: { at: "center", offset: [-2 + dx, -1] } },
            { id: "b", use: "Bubble", props: { to: "p.mouth", text: "Hi" } },
          ]),
          "b",
          "bubble",
        )[0]!,
      );
    const a = at(0);
    const b = at(1);
    assert.ok(Math.abs(b.x0 - a.x0 - 1) < 1e-6);
    assert.ok(Math.abs(b.y0 - a.y0) < 1e-6);
  });

  void test("a reply moves clear of the bubble it avoids", () => {
    const nodes: SceneNode[] = [
      speaker,
      {
        id: "q",
        use: "Person",
        props: { facing: "left" },
        place: { at: "center", offset: [-0.6, -1] },
      },
      {
        id: "b1",
        use: "Bubble",
        props: { to: "p.mouth", text: "Where were you?" },
      },
    ];
    const reply = (avoid: string[]) =>
      run([
        ...nodes,
        {
          id: "b2",
          use: "Bubble",
          props: { to: "q.mouth", text: "Out walking the dog.", avoid },
        },
      ]);
    // The bubbles' bodies, by the text each holds and its padding.
    const overlap = (f: Frame) => {
      const pad = 0.3;
      const a = boxOf(marksOf(f, "b1", "text"));
      const b = boxOf(marksOf(f, "b2", "text"));
      return (
        a.x0 - pad < b.x1 + pad &&
        b.x0 - pad < a.x1 + pad &&
        a.y0 - pad < b.y1 + pad &&
        b.y0 - pad < a.y1 + pad
      );
    };
    assert.ok(overlap(reply([])));
    assert.ok(!overlap(reply(["b1"])));
  });

  void test("wraps a sentence in even lines", () => {
    const f = run([
      speaker,
      {
        id: "b",
        use: "Bubble",
        props: { to: "p.mouth", text: "You never listen to me at all." },
      },
    ]);
    const glyphs = marksOf(f, "b", "text");
    const lines = new Map<number, Mark[]>();
    for (const g of glyphs) {
      const y = Math.round(markBox(g).y0 * 4) / 4;
      lines.set(y, [...(lines.get(y) ?? []), g]);
    }
    assert.equal(lines.size, 2);
    const widths = [...lines.values()].map((l) => {
      const b = boxOf(l);
      return b.x1 - b.x0;
    });
    assert.ok(
      Math.min(...widths) / Math.max(...widths) > 0.6,
      widths.join(", "),
    );
  });

  void test("a thought trails circles shrinking toward its thinker", () => {
    const f = run([
      { id: "d", use: "Dog", props: {}, place: { at: "center" } },
      {
        id: "b",
        use: "Bubble",
        props: { to: "d.head", kind: "thought", text: "uh oh" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const head = f.nodes.get("d")!.anchors.head!;
    const tails = [0, 1, 2].map((i) =>
      markBox(marksOf(f, "b", `tail${i}`)[0]!),
    );
    const size = tails.map((t) => t.x1 - t.x0);
    assert.ok(size[0]! > size[1]! && size[1]! > size[2]!);
    const dist = tails.map((t) =>
      Math.hypot(middle(t)[0] - head[0], middle(t)[1] - head[1]),
    );
    assert.ok(dist[0]! > dist[1]! && dist[1]! > dist[2]!);
  });

  void test("a speech outline is one closed path that reaches its tip", () => {
    const path = speechOutline({ x0: 0, y0: 0, x1: 3, y1: 1 }, 0.3, {
      edge: 0,
      tip: [1, -0.8],
    });
    assert.equal(path.length, 1);
    assert.ok(path[0]!.closed);
    const b = pathBounds(path);
    assert.ok(Math.abs(b.y0 + 0.8) < 1e-9);
    assert.ok(Math.abs(b.x1 - 3) < 1e-9 && Math.abs(b.y1 - 1) < 1e-9);
  });

  void test("names a speaker that is there", () => {
    const f = run([
      speaker,
      { id: "b", use: "Bubble", props: { to: "sam.mouth", text: "Hi" } },
    ]);
    assert.match(
      errors(f).join("\n"),
      /node "b": prop "to": names node "sam", but there is no such node/,
    );
  });
});

/** The lowest point of a mark's outline, in scene space. */
function lowest(m: Mark): Vec {
  let best: Vec = [0, Infinity];
  for (const sub of m.path) {
    for (let i = 0; i < sub.pts.length; i += 6) {
      const x = sub.pts[i]!;
      const y = sub.pts[i + 1]!;
      const sx = m.matrix[0] * x + m.matrix[2] * y + m.matrix[4];
      const sy = m.matrix[1] * x + m.matrix[3] * y + m.matrix[5];
      if (sy < best[1]) {
        best = [sx, sy];
      }
    }
  }
  return best;
}
