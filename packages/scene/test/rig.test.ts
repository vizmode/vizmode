import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import { ALIASES } from "../src/aliases.ts";
import { offered } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Blend } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import { PLANS } from "../src/plans.ts";
import { rigPlaced } from "../src/rig.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import type { Placed } from "../src/skeleton.ts";
import { bone, forward, solve } from "../src/skeleton.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], blend?: ReadonlyMap<string, Blend>): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(
    s,
    STANDARD_COMPONENTS,
    shaper,
    blend === undefined ? {} : { blend },
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** A frame's warnings about reaching, which the lint's layout ones are not. */
function warnings(f: Frame): string[] {
  return f.issues
    .filter(
      (i) => i.severity === "warning" && i.prop?.startsWith("reach") === true,
    )
    .map(formatIssue);
}

/** A node's mark keys, in a set: what transitions match on. */
function keysOf(f: Frame, node: string): Set<string> {
  return new Set(f.marks.filter((m) => m.node === node).map((m) => m.key));
}

function near(a: Vec, b: Vec, eps = 1e-6): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;
}

const rig = (props: Record<string, unknown>, id = "r"): SceneNode => ({
  id,
  use: "Rig",
  props,
});

/** A three-bone arm on a base, as the guide builds one. */
const ARM = {
  base: { length: 0.3, angle: 90, shape: "box", width: 1 },
  shoulder: { from: "base", length: 1.6, angle: -30, shape: "box", width: 0.3 },
  elbow: {
    from: "shoulder",
    length: 1.3,
    angle: -80,
    shape: "box",
    width: 0.24,
  },
  grip: {
    from: "elbow",
    length: 0.35,
    angle: -20,
    shape: "spike",
    width: [0.12, 0.34],
  },
};

void suite("the skeleton", () => {
  void test("places each bone from its parent's end, turning with it", () => {
    const bones = [
      bone("a", null, 1, 0),
      bone("b", "a", 1, 90),
      bone("c", "b", 0.5, 0, { along: 0.5, offset: [0, 0.2] }),
    ];
    const p = forward(bones, { a: 90 });
    assert.ok(near(p.get("a")!.end, [0, 1]));
    assert.ok(near(p.get("b")!.end, [-1, 1]));
    // Halfway along b, then 0.2 to its left, and on along b's line.
    assert.ok(near(p.get("c")!.root, [-0.5, 0.8]));
    assert.ok(near(p.get("c")!.end, [-1, 0.8]));
  });

  void test("a mirrored bone turns the other way, and a range holds a joint", () => {
    const bones = [
      bone("l", null, 1, -90, { mirror: true }),
      bone("r", null, 1, -90, { min: -10, max: 10 }),
    ];
    const p = forward(bones, { l: 30, r: 30 });
    // Both swing out to their own side; the right one only so far.
    assert.ok(p.get("l")!.end[0] < -0.49);
    assert.ok(
      near(p.get("r")!.end, [Math.sin(Math.PI / 18), -Math.cos(Math.PI / 18)]),
    );
  });

  void test("settles its lowest foot on the ground", () => {
    const sk = {
      bones: [
        bone("hip", null, 0, 90),
        bone("thigh", "hip", 1, 180, { foot: true }),
        bone("shin", "thigh", 1, 0, { foot: true }),
      ],
    };
    const standing = solve(sk, {}, { ground: { y: -3 } });
    assert.ok(near(standing.bones.get("shin")!.end, [0, -3]));
    const bent = solve(sk, { thigh: 90, shin: -90 }, { ground: { y: -3 } });
    // Sitting, the hip sinks to the shin's length above the ground.
    assert.ok(near(bent.bones.get("hip")!.root, [0, -2]));
    const lifted = solve(sk, {}, { ground: { y: -3 }, rise: 0.5 });
    assert.ok(near(lifted.bones.get("shin")!.end, [0, -2.5]));
  });

  void test("reaches a point: two bones exactly, keeping the side they bend to", () => {
    const sk = {
      bones: [bone("upper", null, 1, -60), bone("lower", "upper", 1, 60)],
    };
    const before = forward(sk.bones, {});
    const s = solve(sk, {}, { reach: { lower: { to: [1.2, -0.4] } } });
    assert.ok(near(s.bones.get("lower")!.end, [1.2, -0.4], 1e-6));
    const side = (m: ReadonlyMap<string, Placed>): number => {
      const [r, j, e] = [
        m.get("upper")!.root,
        m.get("upper")!.end,
        m.get("lower")!.end,
      ];
      return Math.sign(
        (e[0] - r[0]) * (j[1] - r[1]) - (e[1] - r[1]) * (j[0] - r[0]),
      );
    };
    assert.equal(side(s.bones), side(before));
    // Out of reach, the limb straightens toward the point.
    const far = solve(sk, {}, { reach: { lower: { to: [5, 0] } } });
    assert.ok(near(far.bones.get("lower")!.end, [2, 0], 1e-4));
  });

  void test("reaches with more bones by turning each toward the point", () => {
    const sk = {
      bones: [
        bone("a", null, 1, 90),
        bone("b", "a", 1, -30),
        bone("c", "b", 1, -30),
      ],
    };
    const s = solve(sk, {}, { reach: { c: { to: [1.5, 1.2], bones: 3 } } });
    assert.ok(near(s.bones.get("c")!.end, [1.5, 1.2], 1e-3));
    assert.equal(s.misses, undefined);
  });

  void test("says which reaches stop short, by how far, and how many bones would reach", () => {
    const sk = {
      bones: [
        bone("a", null, 1, 90),
        bone("b", "a", 1, -30),
        bone("c", "b", 1, -30),
      ],
    };
    // Two bones from b's joint at [0, 1] reach 2; the point is 2.5 away.
    const s = solve(sk, {}, { reach: { c: { to: [2.5, 1] } } });
    assert.equal(s.misses?.length, 1);
    const m = s.misses?.[0];
    assert.ok(m !== undefined);
    assert.deepEqual([m.name, m.bone, m.root], ["c", "c", "b"]);
    assert.ok(Math.abs(m.by - 0.5) < 1e-4, String(m.by));
    assert.ok(Math.abs(m.distance - 2.5) < 1e-9);
    assert.ok(Math.abs(m.span - 2) < 1e-6);
    // Bending a as well, from [0, 0], three bones reach the point.
    assert.equal(m.more, 3);
    // Where no number of bones would reach, none is offered.
    const far = solve(sk, {}, { reach: { c: { to: [5, 1] } } });
    assert.equal(far.misses?.[0]?.more, undefined);
    // A joint held to its range stops short of a point within length.
    const held = solve(
      {
        bones: [
          bone("upper", null, 1, 0),
          { ...bone("lower", "upper", 1, 0), min: -10, max: 10 },
        ],
      },
      {},
      { reach: { lower: { to: [1, 1] } } },
    );
    const h = held.misses?.[0];
    assert.ok(h !== undefined && h.distance < h.span && h.by > 0.1);
  });
});

void suite("Rig", () => {
  void test("every plan draws in every pose, its keys and its box the same in each", () => {
    for (const plan of PLANS) {
      const base = run([rig({ plan })]);
      assert.deepEqual(errors(base), [], plan);
      const keys = keysOf(base, "r");
      const box = base.nodes.get("r")!.box;
      // The plan's poses, read back through the error a wrong one gives.
      const message = errors(run([rig({ plan, pose: "?" })]))[0] ?? "";
      const names = /the poses are (.*)$/.exec(message)![1]!.split(", ");
      assert.ok(names.length >= 3, `${plan}: ${names.join(", ")}`);
      for (const pose of names) {
        for (const extra of [{}, { amount: 0.4 }, { stride: 0.3, flap: 0.6 }]) {
          const f = run([rig({ plan, pose, ...extra })]);
          const what = `${plan} ${pose} ${JSON.stringify(extra)}`;
          assert.deepEqual(errors(f), [], what);
          assert.deepEqual(keysOf(f, "r"), keys, what);
          assert.deepEqual(f.nodes.get("r")!.box, box, what);
          assert.ok(
            f.marks.every((m) => m.node !== "r" || m.trueColor === true),
            what,
          );
        }
      }
    }
  });

  void test("keys its bones by name, so each is a part and an anchor", () => {
    const f = run([rig({ plan: "quadruped" })]);
    for (const part of [
      "back",
      "head",
      "tail",
      "legFront",
      "shinBackFar",
      "eye",
    ]) {
      assert.ok(
        f.marks.some((m) => m.node === "r" && m.key.split("/").includes(part)),
        part,
      );
      assert.ok(f.nodes.get("r")!.anchors[part] !== undefined, part);
    }
    assert.ok(f.nodes.get("r")!.anchors.pawFront !== undefined);
  });

  void test("a biped sits on a four-legged plan's saddle, on top of its back, facing either way", () => {
    for (const facing of ["right", "left"]) {
      const f = run([
        { ...rig({ plan: "quadruped", facing }), place: [{ scale: 1.5 }] },
        {
          id: "b",
          use: "Rig",
          props: { plan: "biped", pose: "ride", facing },
          place: { on: "r" },
        },
      ]);
      assert.deepEqual(errors(f), [], facing);
      const mount = f.nodes.get("r")!;
      const saddle = mount.anchors.saddle!;
      const back = f.marks.filter(
        (m) => m.node === "r" && m.key.endsWith("/back"),
      );
      const top = Math.max(...back.map((m) => markBox(m).y1));
      assert.ok(Math.abs(saddle[1] - top) < 0.15, `${facing}: on the back`);
      assert.ok(
        near(f.nodes.get("b")!.anchors.seat!, saddle, 1e-6),
        `${facing}: seated`,
      );
    }
  });

  void test("builds a body of its own bones, reaching for a node by name", () => {
    const f = run([
      {
        id: "part",
        use: "Dot",
        props: { r: 0.1 },
        place: { center: [-1.4, 0.4] },
      },
      rig(
        {
          bones: ARM,
          ground: true,
          pins: true,
          reach: { grip: { to: "part", bones: 3 } },
        },
        "arm",
      ),
    ]);
    assert.deepEqual(errors(f), []);
    const part = f.nodes.get("part")!.box;
    const at: Vec = [(part.x0 + part.x1) / 2, (part.y0 + part.y1) / 2];
    // The grip's middle anchor is half its length short of its end.
    const end = f.nodes.get("arm")!.anchors.grip!;
    assert.ok(
      Math.hypot(end[0] - at[0], end[1] - at[1]) < 0.2,
      JSON.stringify([end, at]),
    );
    assert.ok(keysOf(f, "arm").has("arm/rig/shoulderPin"));
    assert.deepEqual(warnings(f), []);
  });

  void test("warns when a reach stops short, naming the bone, the point and how far", () => {
    const f = run([
      {
        id: "part",
        use: "Dot",
        props: { r: 0.1 },
        place: { center: [2.8, 0.8] },
      },
      rig({ bones: ARM, ground: true, reach: { grip: "part" } }, "arm"),
    ]);
    assert.deepEqual(errors(f), []);
    const w = warnings(f);
    assert.equal(w.length, 1, w.join("\n"));
    assert.match(
      w[0]!,
      /^node "arm": prop "reach\.grip": "grip" stops [\d.]+ short of "part": from the joint of "elbow" the point is [\d.]+ away, and the limb reaches [\d.]+ at full stretch; move the point or the body [\d.]+ nearer, or let 3 bones bend: \{"to": …, "bones": 3\}$/,
    );
    // Straightened, it falls short by the distance less its length:
    // elbow and grip, 1.65 long, or twice that on a rig drawn twice as
    // large, since a named point is measured in the scene.
    const numbers = (s: string) =>
      [...s.matchAll(/(\d+(?:\.\d+)?)(?= (?:short|away|at|nearer))/g)].map(
        (m) => Number(m[1]),
      );
    const [by, distance, span] = numbers(w[0]!) as [number, number, number];
    assert.equal(span, 1.65);
    assert.ok(Math.abs(by - (distance - span)) < 0.02, w[0]);
    const twice = warnings(
      run([
        {
          id: "part",
          use: "Dot",
          props: { r: 0.1 },
          place: { center: [7.5, 0.8] },
        },
        {
          ...rig({ bones: ARM, ground: true, reach: { grip: "part" } }, "arm"),
          place: { scale: 2 },
        },
      ]),
    );
    assert.equal(numbers(twice[0]!)[2], 3.3, twice[0]);
    // An [x, y] point is reported as given.
    const own = warnings(
      run([rig({ bones: ARM, reach: { grip: { to: [9, 0], bones: 3 } } })]),
    );
    assert.match(
      own.join(),
      /"grip" stops [\d.]+ short of \[9, 0\]: from the joint of "shoulder"/,
    );
    assert.doesNotMatch(own.join(), /bones bend/);
  });

  void test("reshapes a plan: a bone resized, one added, one removed with what hangs from it", () => {
    const placed = rigPlaced({
      plan: "quadruped",
      bones: {
        neck: { length: 1 },
        horn: { from: "head", length: 0.4, angle: 70, shape: "spike" },
        tail: null,
      },
    });
    assert.ok(placed.has("horn"));
    assert.ok(!placed.has("tail") && !placed.has("tailTip"));
    assert.equal(placed.get("neck")!.length, 1);
  });

  void test("joints turn bones, and rise lifts the whole body", () => {
    const rest = rigPlaced({ bones: ARM });
    const turned = rigPlaced({ bones: ARM, joints: { shoulder: 30 } });
    assert.ok(!near(rest.get("grip")!.end, turned.get("grip")!.end, 0.1));
    assert.ok(near(rest.get("shoulder")!.root, turned.get("shoulder")!.root));
    const up = rigPlaced({ plan: "biped", joints: { rise: 0.5 } });
    const down = rigPlaced({ plan: "biped" });
    assert.ok(
      near(up.get("head")!.end, [
        down.get("head")!.end[0],
        down.get("head")!.end[1] + 0.5,
      ]),
    );
  });

  void test("feet stay on the ground as it sits, and a stride lifts one", () => {
    const foot = (props: Record<string, unknown>): number =>
      Math.min(
        ...["shinFront", "shinBack", "shinFrontFar", "shinBackFar"].map(
          (b) => rigPlaced({ plan: "quadruped", ...props }).get(b)!.end[1],
        ),
      );
    const ground = foot({});
    assert.ok(Math.abs(foot({ pose: "sit" }) - ground) < 1e-6);
    assert.ok(Math.abs(foot({ pose: "lie" }) - ground) < 1e-6);
    const stepping = rigPlaced({ plan: "quadruped", stride: 0.2 });
    const lifted = [
      "shinFront",
      "shinBack",
      "shinFrontFar",
      "shinBackFar",
    ].some((b) => stepping.get(b)!.end[1] > ground + 0.05);
    assert.ok(lifted);
  });

  void test("a stride and a wingbeat each come round to where they began", () => {
    for (const [plan, prop] of [
      ["quadruped", "stride"],
      ["legs", "stride"],
      ["biped", "stride"],
      ["winged", "flap"],
    ] as const) {
      const one = rigPlaced({ plan, [prop]: 1.3 });
      const two = rigPlaced({ plan, [prop]: 2.3 });
      for (const [name, b] of one) {
        assert.ok(near(b.end, two.get(name)!.end, 1e-9), `${plan} ${name}`);
      }
    }
  });

  void test("while a set changes its pose, its joints turn part way and stay joined", () => {
    const from = { plan: "biped", pose: "stand" };
    const to = { plan: "biped", pose: "wave" };
    const mid = run([rig(to)], new Map([["r", { from, t: 0.5 }]]));
    assert.deepEqual(errors(mid), []);
    assert.equal(mid.unblended?.has("r") ?? false, false);
    const hand = (f: Frame): Vec => f.nodes.get("r")!.anchors.handR!;
    const a = hand(run([rig(from)]));
    const b = hand(run([rig(to)]));
    const m = hand(mid);
    // Raised part way, round the shoulder, not on the line between.
    assert.ok(
      m[1] > a[1] + 0.1 && m[1] < b[1] - 0.1,
      JSON.stringify([a, m, b]),
    );
    assert.deepEqual(keysOf(mid, "r"), keysOf(run([rig(to)]), "r"));
  });

  void test("grows a bird's beak from the front of its face, in every pose", () => {
    for (const pose of ["perch", "fly", "glide"]) {
      const placed = rigPlaced({ plan: "winged", pose });
      const head = placed.get("head")!;
      const beak = placed.get("beak")!;
      const mid: Vec = [
        (head.root[0] + head.end[0]) / 2,
        (head.root[1] + head.end[1]) / 2,
      ];
      const r = head.length / 2;
      const dir: Vec = [
        (head.end[0] - head.root[0]) / head.length,
        (head.end[1] - head.root[1]) / head.length,
      ];
      const from: Vec = [beak.root[0] - mid[0], beak.root[1] - mid[1]];
      // Its root at the face's front, not the middle of the head (the
      // cheek), and its tip well past the face.
      assert.ok(from[0] * dir[0] + from[1] * dir[1] > 0.6 * r, pose);
      assert.ok(Math.hypot(...from) < r, pose);
      assert.ok(
        Math.hypot(beak.end[0] - mid[0], beak.end[1] - mid[1]) > 1.5 * r,
        pose,
      );
    }
  });

  void test("faces left by turning its drawing over, anchors and box with it", () => {
    const right = run([rig({ plan: "winged" })]);
    const left = run([rig({ plan: "winged", facing: "left" })]);
    const r = right.nodes.get("r")!;
    const l = left.nodes.get("r")!;
    const cx = (b: typeof r.box): number => (b.x0 + b.x1) / 2;
    const beak = (n: typeof r): number => n.anchors.beak![0] - cx(n.box);
    assert.ok(Math.abs(beak(r) + beak(l)) < 1e-6);
    assert.deepEqual(keysOf(left, "r"), keysOf(right, "r"));
  });

  void test("errors name the bone, the prop and what there is", () => {
    const err = (props: Record<string, unknown>): string =>
      errors(run([rig(props)])).join("\n");
    assert.match(err({}), /bones": a Rig needs bones: give it a "plan"/);
    assert.match(
      err({ bones: { arm: { from: "torsoo", length: 1 } } }),
      /bones\.arm\.from": bone "arm" hangs from "torsoo", but there is no such bone/,
    );
    assert.match(
      err({ plan: "biped", bones: { tail: { from: "hips" } } }),
      /bones\.tail\.length": bone "tail" is new, so it needs a "length"/,
    );
    assert.match(
      err({
        bones: { a: { from: "b", length: 1 }, b: { from: "a", length: 1 } },
      }),
      /bone "a" hangs from itself/,
    );
    assert.match(
      err({ plan: "quadruped", joints: { legFrnt: 10 } }),
      /joints\.legFrnt": there is no joint "legFrnt" \(did you mean "legFront"\?\)/,
    );
    assert.match(
      err({ plan: "winged", pose: "soar" }),
      /"pose": there is no pose "soar".*the poses are perch, fly, glide, peck/,
    );
    assert.match(
      err({ plan: "biped", reach: { hand: [0, 0] } }),
      /reach\.hand": this Rig has nothing named "hand" to reach with/,
    );
    assert.match(
      err({ bones: { arm: { length: 1, shape: "blob" } } }),
      /bones\.arm\.shape/,
    );
    assert.match(
      err({ bones: { "my.arm": { length: 1 } } }),
      /bones\.my\.arm": "my\.arm" cannot name a bone/,
    );
  });

  void test("is offered and taught; the retired names are not", () => {
    assert.ok(offered(STANDARD_COMPONENTS).includes("Rig"));
    for (const name of ALIASES.keys()) {
      assert.ok(!offered(STANDARD_COMPONENTS).includes(name), name);
    }
  });
});

void suite("the dressed plans pose as Rig does", () => {
  void test("Person keeps its keys in every pose, stride and reach", () => {
    const person = (props: Record<string, unknown>): SceneNode => ({
      id: "p",
      use: "Person",
      props: { facing: "right", ...props },
    });
    const keys = keysOf(run([person({})]), "p");
    for (const props of [
      { pose: "sit" },
      { pose: "wave", amount: 0.5 },
      { stride: 0.4 },
      { reach: { handR: [1, 0.5] } },
      { pose: "think", joints: { head: 10 } },
    ]) {
      const f = run([person(props)]);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      assert.deepEqual(keysOf(f, "p"), keys, JSON.stringify(props));
    }
  });

  void test("Person reaches a node with its hand, the arm bending to it", () => {
    const f = run([
      { id: "p", use: "Person", props: { reach: { handR: "box" } } },
      {
        id: "box",
        use: "Dot",
        props: { r: 0.1 },
        place: { center: [0.9, 0.3] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const b = f.nodes.get("box")!.box;
    const hand = f.nodes.get("p")!.anchors.handR!;
    assert.ok(
      near(hand, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], 1e-3),
      JSON.stringify(hand),
    );
    assert.deepEqual(warnings(f), []);
    assert.match(
      warnings(
        run([
          { id: "p", use: "Person", props: { reach: { handR: "box" } } },
          {
            id: "box",
            use: "Dot",
            props: { r: 0.1 },
            place: { center: [5, 3] },
          },
        ]),
      ).join(),
      /^node "p": prop "reach\.handR": "forearmR" stops [\d.]+ short of "box": from the joint of "upperArmR" the point is [\d.]+ away, and the limb reaches [\d.]+ at full stretch; move the point or the body [\d.]+ nearer$/,
    );
    assert.match(
      errors(
        run([{ id: "p", use: "Person", props: { reach: { hand: [0, 0] } } }]),
      ).join(),
      /reach\.hand": Person has nothing named "hand" to reach with.*handL, handR, footL, footR/,
    );
  });

  void test("Person's stride walks, and at none it stands as it did", () => {
    const at = (stride: number) =>
      run([
        { id: "p", use: "Person", props: { facing: "right", stride } },
      ]).nodes.get("p")!.anchors;
    const still = at(0);
    const step = at(0.25);
    assert.ok(!near(still.footL!, step.footL!, 0.05));
    assert.ok(near(at(1.25).footL!, step.footL!, 1e-9));
  });

  void test("Quadruped keeps its keys in every pose, amount, reach and stride", () => {
    const animal = (props: Record<string, unknown>): SceneNode => ({
      id: "a",
      use: "Quadruped",
      props,
    });
    const keys = keysOf(run([animal({})]), "a");
    for (const props of [
      { pose: "sit" },
      { pose: "lie", amount: 0.5 },
      { stride: 0.3 },
      { reach: { pawFront: [1.4, -0.2] } },
      { pose: "run" },
    ]) {
      const f = run([animal(props)]);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      assert.deepEqual(keysOf(f, "a"), keys, JSON.stringify(props));
    }
  });

  void test("Quadruped's amount carries it from standing, and a set blends its stance", () => {
    const paw = (props: Record<string, unknown>, blend?: Blend): Vec =>
      run(
        [{ id: "a", use: "Quadruped", props }],
        blend === undefined ? undefined : new Map([["a", blend]]),
      ).nodes.get("a")!.anchors.head!;
    const stand = paw({});
    const sit = paw({ pose: "sit" });
    assert.ok(near(paw({ pose: "sit", amount: 0 }), stand, 1e-9));
    const half = paw({ pose: "sit" }, { from: { pose: "stand" }, t: 0.5 });
    assert.ok(half[1] > Math.min(stand[1], sit[1]) - 1e-9);
    assert.ok(!near(half, stand, 0.01) && !near(half, sit, 0.01));
  });

  void test("Avian's amount carries it from perched, its keys unchanged", () => {
    const bird = (props: Record<string, unknown>): Frame =>
      run([{ id: "b", use: "Avian", props }]);
    const perch = bird({});
    assert.deepEqual(
      bird({ pose: "fly", amount: 0 }).nodes.get("b")!.anchors,
      perch.nodes.get("b")!.anchors,
    );
    for (const pose of ["peck", "fly"]) {
      for (const amount of [0.5, 1]) {
        const f = bird({ pose, amount });
        assert.deepEqual(errors(f), []);
        assert.deepEqual(
          keysOf(f, "b"),
          keysOf(perch, "b"),
          `${pose} ${amount}`,
        );
      }
    }
  });

  void test("the retired names keep their keys across their poses", () => {
    for (const [name, poses] of [
      ["Dog", ["stand", "sit", "lie", "bow"]],
      ["Bird", ["perch", "peck", "fly"]],
    ] as const) {
      const keys = keysOf(run([{ id: "x", use: name, props: {} }]), "x");
      for (const pose of poses) {
        const f = run([{ id: "x", use: name, props: { pose } }]);
        assert.deepEqual(errors(f), [], `${name} ${pose}`);
        assert.deepEqual(keysOf(f, "x"), keys, `${name} ${pose}`);
      }
    }
  });
});

/**
 * Person, Quadruped and Avian, hashed as the code before they stood on
 * the shared skeleton drew them, through drawingDigest: the skeleton
 * sums the same angles in another order, so the last digits of a float
 * may differ, and nothing drawn may. Hashed again when figures went
 * flat (2026-12-07), which changed their paint and not one point of
 * their geometry, when whiskers, wing bars and a tail's strands took a
 * pen's weight, and when digests rounded to a millionth, not 1e-8, so
 * as to be the same on x86-64 (#168). The hooked owl was hashed again
 * when the hook was redrawn on purpose (2026-12-14, notebooks/assets.md):
 * from the front, a narrow hook pointing down its length. The horse
 * was hashed again when a long snout's mouth was shortened to the
 * muzzle's end on purpose (2026-12-15, notebooks/assets.md).
 * The three people were hashed again when their shoes were set on the
 * ground and their trousers ended inside them on purpose (2026-12-23,
 * notebooks/scene.md): only each leg's shin and foot changed.
 */
const BEFORE: [string, Record<string, unknown>, string][] = [
  ["Person", { pose: "stand", facing: "front" }, "d6d3bb1620d49910"],
  [
    "Person",
    {
      pose: "wave",
      joints: { armL: 30, kneeR: 20, head: 10, lean: -8 },
      label: "Sam",
      hair: "long",
    },
    "4065deeb0a5581c7",
  ],
  [
    "Person",
    {
      pose: "sit",
      facing: "left",
      joints: { legL: 15 },
      hair: "bun",
      mood: "crying",
    },
    "d1fc627562559683",
  ],
  ["Quadruped", { pose: "stand" }, "8711e34d421ea4fd"],
  [
    "Quadruped",
    {
      ears: "pointy",
      tail: "hair",
      feet: "hooves",
      mane: "crest",
      proportions: {
        height: 1.5,
        neck: 1.6,
        neckWidth: 1.6,
        snout: 2,
        jaw: 1.7,
        muzzle: 0.85,
        limbs: 0.75,
        hock: 0.8,
      },
      pose: "run",
    },
    "8d7f9c0597a30576",
  ],
  ["Avian", { pose: "fly" }, "963d69fad7a76d54"],
  [
    "Avian",
    {
      face: "front",
      tufts: true,
      iris: "#f2b52a",
      beak: "hook",
      talons: true,
      markings: "bars",
      posture: 82,
      tail: "square",
      proportions: { length: 1.3, girth: 1.35, head: 1.6 },
      pose: "perch",
    },
    "2a35688152adec5a",
  ],
];

void suite("the dressed plans, rebuilt", () => {
  void test("draw exactly as they did before they stood on the skeleton", () => {
    const ctx = {
      shapeOf: () => undefined,
      placement: () => undefined,
      nodeInfo: () => undefined,
    } as never;
    // `scaleWidth` changes nothing at the scale these are drawn at: it
    // widens their strokes only when the node is scaled. The anchors
    // added since, for one body sitting on another, are new points, and
    // move none that were there.
    const added = new Set([
      "scaleWidth",
      "seat",
      "shoulderL",
      "shoulderR",
      "saddle",
    ]);
    for (const [name, props, hash] of BEFORE) {
      const c = STANDARD_COMPONENTS.get(name)!;
      const p = c.props.parse(props);
      const drawn = [
        c.render(p, ctx),
        c.anchors?.(p, ctx) ?? null,
        c.bounds?.(p, ctx) ?? null,
      ];
      assert.equal(
        drawingDigest(drawn, added),
        hash,
        `${name} ${JSON.stringify(props)}`,
      );
    }
  });
});
