import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { keepRenders } from "../src/memo.ts";
import type { Box, Matrix, Vec } from "../src/geometry.ts";
import { apply } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { orbitPath } from "../src/orbit.ts";
import { pathBounds, pointAt } from "../src/path.ts";
import { clipToDisc } from "../src/planet.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle } from "../src/std.ts";

const shaper = await testShaper();

// These components record what each render saw, so every render must
// run, rather than a kept one stand in for it (memo.ts).
keepRenders(false);

/** What a node that reads its own placement saw, pass by pass. */
let placements: (Matrix | undefined)[] = [];

const Seer = component({
  props: z.object({}),
  render: (_p, ctx) => {
    placements.push(ctx.placement());
    return circle(0.5, { key: "c" });
  },
  bounds: () => [-0.5, -0.5, 0.5, 0.5],
});

const library = new Map([...STANDARD_COMPONENTS, ["Seer", Seer]]);

function run(nodes: SceneNode[], params: Scene["params"] = {}): Frame {
  placements = [];
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, library, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, node: string, part: string): Mark[] {
  return f.marks.filter(
    (m) => m.node === node && m.key.split("/").includes(part),
  );
}

function middle(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function near(a: Vec, b: Vec, eps = 1e-6): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;
}

/** The angle from one point to another, in degrees. */
function angle(from: Vec, to: Vec): number {
  return (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
}

function sameAngle(a: number, b: number, eps = 1e-3): boolean {
  const d = ((((a - b) % 360) + 540) % 360) - 180;
  return Math.abs(d) <= eps;
}

void suite("ctx.placement", () => {
  void test("is undefined on the first layout, and where the node landed on the second", () => {
    run([{ id: "s", use: "Seer", props: {}, place: { center: [2, -1] } }]);
    assert.equal(placements.length, 2);
    assert.equal(placements[0], undefined);
    assert.deepEqual(apply(placements[1]!, 0, 0), [2, -1]);
  });

  void test("follows a node riding a path, value by value", () => {
    const nodes: SceneNode[] = [
      { id: "orbit", use: "Orbit", props: { r: 3 }, place: { center: [0, 0] } },
      {
        id: "s",
        use: "Seer",
        props: {},
        place: { along: "orbit.path", param: "t" },
      },
    ];
    run(nodes, { t: { value: 0.25, min: 0, max: 1 } });
    const at = apply(placements[1]!, 0, 0);
    assert.ok(near(at, [0, 3], 1e-3), `at ${at.join(", ")}`);
  });

  void test("a scene whose components never ask evaluates once", () => {
    const f = run([{ id: "d", use: "Dot", props: {} }]);
    assert.deepEqual(errors(f), []);
    assert.equal(placements.length, 0);
  });
});

void suite("Sun", () => {
  void test("draws a disc under its corona, in its own colors, its box the disc", () => {
    const f = run([{ id: "sun", use: "Sun", props: { r: 1 } }]);
    assert.deepEqual(errors(f), []);
    const disc = marksOf(f, "sun", "disc");
    const corona = marksOf(f, "sun", "corona");
    assert.equal(disc.length, 1);
    assert.equal(corona.length, 1);
    assert.ok((disc[0]!.glow ?? 0) > 0);
    assert.equal(corona[0]!.blend, "screen");
    // The corona is a wash, never a fill that would hide what is beneath.
    assert.ok(corona[0]!.opacity < 0.5);
    assert.ok(f.marks.every((m) => m.trueColor === true));
    const box = f.nodes.get("sun")!.box;
    assert.deepEqual([box.x0, box.y0, box.x1, box.y1], [-1, -1, 1, 1]);
  });

  void test("gone dark, it loses its light and keeps a faint disc, in the same box", () => {
    const f = run([{ id: "sun", use: "Sun", props: { r: 1, shine: 0 } }]);
    assert.deepEqual(errors(f), []);
    assert.equal(marksOf(f, "sun", "corona").length, 0);
    const disc = marksOf(f, "sun", "disc")[0]!;
    assert.equal(disc.glow ?? 0, 0);
    assert.ok(disc.stroke !== null && disc.stroke[3] > 0.9, "a rim shows");
    const box = f.nodes.get("sun")!.box;
    assert.deepEqual([box.x0, box.y0, box.x1, box.y1], [-1, -1, 1, 1]);
  });

  void test("takes any color, and says which one is wrong", () => {
    assert.deepEqual(
      errors(run([{ id: "sun", use: "Sun", props: { color: "#88ccff" } }])),
      [],
    );
    const bad = errors(
      run([{ id: "sun", use: "Sun", props: { color: "sky" } }]),
    );
    assert.ok(bad.length > 0);
    assert.ok(
      bad.every((e) => e.includes('"sky" is not a color')),
      bad.join(),
    );
  });
});

void suite("Orbit", () => {
  void test("starts at from and goes counterclockwise by default", () => {
    const p = orbitPath({ r: 2, from: 90 });
    assert.ok(near(pointAt(p, 0)!, [0, 2], 1e-9));
    assert.ok(near(pointAt(p, 0.25)!, [-2, 0], 1e-3));
    assert.ok(p.every((s) => s.closed));
    const cw = orbitPath({ r: 2, from: 90, direction: "clockwise" });
    assert.ok(near(pointAt(cw, 0.25)!, [2, 0], 1e-3));
  });

  void test("runs from one angle to another the way it goes", () => {
    const p = orbitPath({ r: 1, from: 0, to: 90 });
    assert.ok(p.every((s) => !s.closed));
    assert.ok(near(pointAt(p, 1)!, [0, 1], 1e-9));
    // Clockwise from 0 to 90 is the long way, three quarters round.
    const long = orbitPath({ r: 1, from: 0, to: 90, direction: "clockwise" });
    assert.ok(near(pointAt(long, 1 / 3)!, [0, -1], 1e-3));
    assert.ok(near(pointAt(long, 2 / 3)!, [-1, 0], 1e-3));
    assert.ok(near(pointAt(long, 1)!, [0, 1], 1e-9));
  });

  void test("squash flattens it into an ellipse", () => {
    const b = pathBounds(orbitPath({ r: 3, squash: 0.25 }));
    assert.ok(Math.abs(b.x1 - 3) < 1e-9 && Math.abs(b.y1 - 0.75) < 1e-9);
  });

  void test("centers on a node, and carries a rider round it", () => {
    const f = run(
      [
        { id: "sun", use: "Sun", props: {}, place: { center: [-2, 1] } },
        {
          id: "orbit",
          use: "Orbit",
          props: { r: 3, from: 0 },
          place: { origin: "sun" },
        },
        {
          id: "earth",
          use: "Planet",
          props: { r: 0.4 },
          place: { along: "orbit.path", param: "t" },
        },
      ],
      { t: { value: 1.5, min: 0, max: 2 } },
    );
    assert.deepEqual(errors(f), []);
    // Past 1, a whole orbit goes round again: halfway, on the far side.
    const at = middle(f.nodes.get("earth")!.box);
    assert.ok(near(at, [-5, 1], 1e-3), `at ${at.join(", ")}`);
    assert.deepEqual(f.nodes.get("orbit")!.anchors.start, [1, 1]);
  });

  void test("anchors its ends, and draws as many arrowheads as asked", () => {
    const f = run([
      {
        id: "o",
        use: "Orbit",
        props: { r: 2, from: 0, to: 180, arrows: 2 },
        place: { origin: [0, 0] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("o")!;
    assert.ok(near(info.anchors.start!, [2, 0]));
    assert.ok(near(info.anchors.end!, [-2, 0]));
    assert.equal(marksOf(f, "o", "arrows").length, 2);
    // The last head sits at the end.
    const last = middle(markBox(marksOf(f, "o", "a1")[0]!));
    assert.ok(Math.hypot(last[0] + 2, last[1]) < 0.3);
  });

  void test("an orbit with no length is refused, naming the prop", () => {
    const f = run([{ id: "o", use: "Orbit", props: { from: 30, to: 30 } }]);
    assert.deepEqual(errors(f), [
      `node "o": prop "to": "from" and "to" are both 30°, so the orbit has no length; leave "to" out for a whole orbit`,
    ]);
  });
});

void suite("Planet", () => {
  /** The direction of a planet's day anchor from its middle, in degrees. */
  function dayAngle(f: Frame, id: string): number {
    const info = f.nodes.get(id)!;
    return angle(middle(info.box), info.anchors.day!);
  }

  void test("faces its day side to a light given in degrees", () => {
    const f = run([{ id: "p", use: "Planet", props: { light: 30 } }]);
    assert.deepEqual(errors(f), []);
    assert.ok(sameAngle(dayAngle(f, "p"), 30));
    assert.equal(marksOf(f, "p", "night").length, 1);
    assert.equal(marksOf(f, "p", "night")[0]!.blur! > 0, true);
  });

  void test("faces the sun from wherever its orbit carries it", () => {
    for (const t of [0, 0.2, 0.45, 0.8]) {
      const f = run(
        [
          { id: "sun", use: "Sun", props: {}, place: { center: [-1, 0.5] } },
          {
            id: "orbit",
            use: "Orbit",
            props: { r: 3, squash: 0.6 },
            place: { origin: "sun" },
          },
          {
            id: "earth",
            use: "Planet",
            props: { r: 0.5, light: "sun" },
            place: { along: "orbit.path", param: "t" },
          },
        ],
        { t: { value: t, min: 0, max: 1 } },
      );
      assert.deepEqual(errors(f), []);
      const earth = middle(f.nodes.get("earth")!.box);
      assert.ok(
        sameAngle(dayAngle(f, "earth"), angle(earth, [-1, 0.5])),
        `at t = ${t}`,
      );
    }
  });

  void test("turned or flipped by its placement, still faces the light", () => {
    const f = run([
      { id: "lamp", use: "Dot", props: {}, place: { center: [4, 0] } },
      {
        id: "p",
        use: "Planet",
        props: { light: "lamp" },
        place: [{ center: [0, 0] }, { scale: 2 }],
        rotate: 90,
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.ok(sameAngle(dayAngle(f, "p"), 0), `${dayAngle(f, "p")}`);
  });

  void test("a light that names no node is an error for the author", () => {
    const f = run([{ id: "p", use: "Planet", props: { light: "sunn" } }]);
    assert.deepEqual(errors(f), [
      `node "p": prop "light": names node "sunn", but there is no such node`,
    ]);
  });

  void test("lit from in front shows no night; lit 0 is night all over", () => {
    const full = run([
      { id: "p", use: "Planet", props: { light: 0, elevation: 90 } },
    ]);
    assert.equal(marksOf(full, "p", "night").length, 0);
    const out = run([
      { id: "p", use: "Planet", props: { light: 0, lit: 0, night: 0.8 } },
    ]);
    const dusk = marksOf(out, "p", "dusk");
    assert.equal(dusk.length, 1);
    assert.ok(Math.abs(dusk[0]!.opacity - 0.8) < 1e-9);
    assert.equal(marksOf(out, "p", "atmosphere").length, 0);
  });

  void test("Earth draws its land and ice, and spinning turns them", () => {
    const a = run([{ id: "p", use: "Planet", props: { r: 1 } }]);
    assert.deepEqual(errors(a), []);
    for (const part of ["body", "land", "ice", "atmosphere", "limb"]) {
      assert.ok(marksOf(a, "p", part).length > 0, part);
    }
    assert.ok(a.marks.every((m) => m.trueColor === true));
    const b = run([{ id: "p", use: "Planet", props: { r: 1, spin: 90 } }]);
    const land = (f: Frame) => middle(markBox(marksOf(f, "p", "land")[0]!));
    assert.ok(!near(land(a), land(b), 0.05));
    // Every bit of land stays on the disc.
    for (const f of [a, b]) {
      const box = markBox(marksOf(f, "p", "land")[0]!);
      assert.ok(Math.max(-box.x0, -box.y0, box.x1, box.y1) <= 1 + 1e-6);
    }
  });

  void test("a plain sphere takes a color; the moon and Mars have their own", () => {
    const f = run([
      { id: "p", use: "Planet", props: { kind: "plain", color: "#ff0000" } },
      { id: "m", use: "Planet", props: { kind: "moon" } },
      { id: "r", use: "Planet", props: { kind: "mars" } },
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(marksOf(f, "p", "body")[0]!.fill, [1, 0, 0, 1]);
    assert.ok(marksOf(f, "m", "maria").length > 0);
    assert.ok(marksOf(f, "r", "ice").length > 0);
  });
});

void suite("clipToDisc", () => {
  /** A square ring of longitudes and latitudes, counterclockwise. */
  const square = (lon: number, lat: number, half: number): Float64Array =>
    Float64Array.from([
      lon - half,
      lat - half,
      lon + half,
      lat - half,
      lon + half,
      lat + half,
      lon - half,
      lat + half,
    ]);

  /** Looking straight at longitude 0, latitude 0. */
  const front = (lon: number, lat: number) => {
    const r = Math.PI / 180;
    return [
      Math.cos(lat * r) * Math.sin(lon * r),
      Math.sin(lat * r),
      Math.cos(lat * r) * Math.cos(lon * r),
    ] as const;
  };

  void test("keeps what is wholly in front, and drops what is wholly behind", () => {
    assert.equal(clipToDisc([square(0, 0, 10)], front)[0]!.length, 4);
    assert.deepEqual(clipToDisc([square(180, 0, 10)], front), []);
  });

  void test("cuts what crosses the limb, and closes it along the limb", () => {
    const loops = clipToDisc([square(90, 0, 20)], front);
    assert.equal(loops.length, 1);
    const loop = loops[0]!;
    // Nothing past the limb, and the cut runs along it.
    assert.ok(loop.every(([x, y]) => Math.hypot(x, y) <= 1 + 1e-9));
    const onLimb = loop.filter(
      ([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-9,
    );
    assert.ok(onLimb.length >= 3, `${onLimb.length} points on the limb`);
    // The square reaches from 70° east past the limb: its near corners,
    // at 20° north and south, are the least far right.
    const xs = loop.map(([x]) => x);
    const r = Math.PI / 180;
    const corner = Math.cos(20 * r) * Math.sin(70 * r);
    assert.ok(Math.abs(Math.min(...xs) - corner) < 1e-9);
  });

  void test("joins two pieces of one outline seen on either side", () => {
    // A band across the back from 60° east round to 60° west, which
    // shows at both edges of the disc as two separate pieces. Its edges
    // run along its latitudes in short steps, as coastlines do.
    const pts: number[] = [];
    for (let lon = 60; lon <= 300; lon += 5) {
      pts.push(lon, -10);
    }
    for (let lon = 300; lon >= 60; lon -= 5) {
      pts.push(lon, 10);
    }
    const band = Float64Array.from(pts);
    const loops = clipToDisc([band], front);
    assert.equal(loops.length, 2);
  });
});
