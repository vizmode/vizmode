/**
 * The anatomy figures that move (src/figure-motion.ts): measured on the
 * outlines as they are drawn at each count, never on what the generator
 * asked for.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { versionOf } from "../scripts/figure-asset.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { flowed, posed, posesAt } from "../src/figure-motion.ts";
import type { Figure, FigureMotion } from "../src/figure.ts";
import { decodeLoop } from "../src/figure.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../anatomy/", import.meta.url);

const textOf = (name: string) =>
  fs.readFileSync(new URL(`figures/${name}.json`, DIR), "utf8");
const figure = (name: string) => JSON.parse(textOf(name)) as Figure;

setAssetLoader((name, version) => {
  for (const file of [`figures/${name}.json`, `kept/${name}/${version}.json`]) {
    const url = new URL(file, DIR);
    if (fs.existsSync(url)) {
      const text = fs.readFileSync(url, "utf8");
      if (versionOf(text) === version) {
        return JSON.parse(text) as Figure;
      }
    }
  }
  return undefined;
});

function draw(props: Record<string, unknown>, version?: string): Frame {
  const name = props["figure"] as string;
  return evaluateScene(
    {
      name: "t",
      nodes: [{ id: "f", use: "Anatomy", props }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
    {
      assets: {
        [name]: { version: version ?? versionOf(textOf(name)), sources: [] },
      },
    },
  );
}

/** How far a bent piece's rounding can take it, in the frame's units: a millionth. */
const ROUNDING = 1e-6;

/** Every figure that moves, with its motion. */
const MOVING = fs
  .readdirSync(new URL("figures/", DIR))
  .map((f) => figure(f.replace(/\.json$/, "")))
  .flatMap((f) =>
    f.body.motion === undefined
      ? []
      : [{ name: f.name, body: f.body, motion: f.body.motion }],
  );

/** A part's loops at a count, each piece's apart. */
function piecesAt(
  m: FigureMotion,
  key: string,
  count: number,
  layer: "d" | "section" = "d",
): Vec[][][] {
  const poses = posesAt(m, count);
  return m.parts
    .find((p) => p.key === key)!
    .pieces!.map((q) =>
      (q[layer] ?? []).map((enc) => posed(poses[q.warp]!, enc)),
    );
}

const areaOf = (loops: readonly (readonly Vec[])[]) =>
  Math.abs(
    loops.reduce(
      (sum, l) =>
        sum +
        l.reduce((s, [x, y], i) => {
          const [u, v] = l[(i + 1) % l.length]!;
          return s + (x * v - u * y) / 2;
        }, 0),
      0,
    ),
  );

/** How high outlines are where they cross a line straight up and down. */
const crossings = (loops: readonly (readonly Vec[])[], x: number) =>
  loops.flatMap((l) =>
    l.flatMap(([ax, ay], i) => {
      const [bx, by] = l[(i + 1) % l.length]!;
      return ax > x === bx > x ? [] : [ay + ((by - ay) * (x - ax)) / (bx - ax)];
    }),
  );

/** How near two outlines come, in pixels. */
const gapOf = (a: readonly Vec[][], b: readonly Vec[][]) =>
  Math.min(
    ...a
      .flat()
      .flatMap(([x, y]) => b.flat().map(([u, v]) => Math.hypot(x - u, y - v))),
  );

void suite("a figure that moves", () => {
  void test("is at rest the figure its parts draw, at no count and at each it comes round to", () => {
    assert.ok(MOVING.length > 0);
    for (const { name, motion } of MOVING) {
      const still = draw({ figure: name }).marks;
      const rests =
        motion.round === true ? [0, motion.to, 3 * motion.to, -motion.to] : [0];
      for (const count of rests) {
        assert.deepEqual(
          draw({ figure: name, [motion.prop]: count }).marks,
          still,
          `${name} at ${count}`,
        );
      }
    }
  });

  void test("moves in pieces that at rest lie where its parts do", () => {
    for (const { name, body, motion } of MOVING) {
      assert.deepEqual(
        motion.parts.map((p) => p.key).sort(),
        [...body.parts, ...(motion.carries ?? [])].map((p) => p.key).sort(),
        name,
      );
      for (const { key, d } of motion.carries ?? []) {
        const moving = motion.parts.find((p) => p.key === key);
        assert.deepEqual(
          moving?.pieces?.map((q) => q.d),
          [d],
          name,
        );
      }
      const poses = posesAt(motion, 0);
      for (const { key, pieces } of motion.parts) {
        for (const q of pieces ?? []) {
          for (const enc of q.d) {
            const at = posed(poses[q.warp]!, enc);
            const rest = posed(
              { ...poses[q.warp]!, to: poses[q.warp]!.warp.at },
              enc,
            );
            const off = Math.max(
              ...at.map(([x, y], i) =>
                Math.hypot(x - rest[i]![0], y - rest[i]![1]),
              ),
            );
            assert.ok(off < 0.5, `${name}.${key} is ${off} pixels off`);
          }
        }
      }
    }
  });

  void test("holds its frame, and stays within it", () => {
    for (const { name, motion } of MOVING) {
      const boxAt = (count: number) => {
        const f = draw({ figure: name, [motion.prop]: count });
        assert.deepEqual(
          f.issues.filter((i) => i.severity === "error").map(formatIssue),
          [],
        );
        const boxes = f.marks.map(markBox);
        return {
          frame: f.nodes.get("f")!.box,
          x0: Math.min(...boxes.map((b) => b.x0)),
          y0: Math.min(...boxes.map((b) => b.y0)),
          x1: Math.max(...boxes.map((b) => b.x1)),
          y1: Math.max(...boxes.map((b) => b.y1)),
        };
      };
      const still = boxAt(0);
      for (let i = 1; i < 12; i++) {
        const now = boxAt((motion.to * i) / 12);
        assert.deepEqual(now.frame, still.frame);
        // Some are cut by their frame, as a limb is, and reach it at rest.
        // A part the frame cuts that bends can be a spline's rounding
        // past it, which is not leaving it.
        const [x0, y0] = (["x0", "y0"] as const).map(
          (k) => Math.min(still.frame[k], still[k]) - ROUNDING,
        ) as [number, number];
        const [x1, y1] = (["x1", "y1"] as const).map(
          (k) => Math.max(still.frame[k], still[k]) + ROUNDING,
        ) as [number, number];
        assert.ok(
          now.x0 >= x0 && now.y0 >= y0 && now.x1 <= x1 && now.y1 <= y1,
          `${name} at ${(motion.to * i) / 12} leaves its frame`,
        );
      }
    }
  });

  void test("keeps what has not moved, so nothing is drawn again for it", () => {
    for (const { motion } of MOVING) {
      const was = posesAt(motion, motion.to * 0.3);
      assert.ok(posesAt(motion, motion.to * 0.3).every((p, i) => p === was[i]));
    }
  });

  void test("is refused by a figure that has no such motion, with how to find one", () => {
    const why = (props: Record<string, unknown>, version?: string) =>
      draw(props, version).issues.map(formatIssue).join("\n");
    assert.match(
      why({ figure: "skull", heartbeat: 1 }),
      /skull has no heartbeat; scene_library \{"assets": "heart chambers beat"\}/,
    );
    // A story's pinned version drawn before it moved says so too.
    const before = "ef5eac9f7280b206";
    const old = { figure: "heart_chambers" };
    assert.deepEqual(draw(old, before).marks, draw(old).marks);
    assert.match(
      why({ ...old, heartbeat: 1 }, before),
      /heart_chambers has no heartbeat/,
    );
  });
});

void suite("a heartbeat", () => {
  const chambers = figure("heart_chambers").body.motion!;
  const left = figure("heart_left_side").body.motion!;
  /**
   * A chamber's room at a count: what its outline goes round, its cut
   * wall left out. A vein's opening in its far wall is room too.
   */
  const roomOf = (m: FigureMotion, key: string) => (t: number) =>
    Math.max(
      ...piecesAt(m, key, t)
        .flat()
        .map((l) => areaOf([l])),
    ) - areaOf(piecesAt(m, key, t, "section").flat());
  /** How far apart a valve's two cut leaflets are: its last two pieces. */
  const apart =
    (m: FigureMotion, key: string, layer: "d" | "section" = "d") =>
    (t: number) => {
      const [a, b] = piecesAt(m, key, t, layer).slice(-2);
      return gapOf(a!, b!);
    };
  const tricuspid = apart(chambers, "tricuspid_valve");
  const mitral = apart(chambers, "mitral_valve");
  // By their cuts alone: their cords cross behind.
  const mitralCut = apart(left, "mitral_valve", "section");
  const aortic = apart(left, "aortic_valve");
  const times = Array.from({ length: 41 }, (_, i) => i / 10);
  /** The first count a thing holds at, and the last. */
  const span = (is: (t: number) => boolean) => {
    const at = times.filter(is);
    return [at[0]!, at.at(-1)!] as const;
  };
  // Shut is edges that touch: nearer than an outline is wide.
  const SHUT = 9;

  void test("squeezes the atria first, then the ventricles, both sides together", () => {
    for (const side of ["left", "right"]) {
      const atrium = roomOf(chambers, `${side}_atrium`);
      const ventricle = roomOf(chambers, `${side}_ventricle`);
      assert.ok(atrium(1) < 0.9 * atrium(0), `${side} atrium`);
      // The ventricles have not begun by then: they are filled by it.
      assert.ok(ventricle(1) > ventricle(0), `${side} ventricle fills`);
      assert.ok(ventricle(2) > ventricle(0));
      // With every valve shut none leaves: as full at 2 as the atria left it.
      assert.ok(
        Math.abs(ventricle(2) / ventricle(1) - 1) < 0.02,
        `${side} ventricle holds`,
      );
      assert.ok(ventricle(3) < 0.75 * ventricle(2), `${side} ventricle`);
      // And the atria fill again as the ventricles empty.
      assert.ok(atrium(3) > atrium(1));
    }
    // Step for step, the two sides are as far through it as each other.
    const through = (key: string, t: number) => {
      const room = roomOf(chambers, key);
      return (room(2) - room(t)) / (room(2) - room(3));
    };
    for (const t of [2.2, 2.4, 2.6, 2.8, 3.5, 3.7]) {
      const [l, r] = ["left_ventricle", "right_ventricle"].map((k) =>
        through(k, t),
      );
      assert.ok(Math.abs(l! - r!) < 0.12, `at ${t}: ${l} and ${r}`);
    }
  });

  void test("shuts the valves between the chambers before it opens those to the arteries", () => {
    for (const gap of [tricuspid, mitral, mitralCut]) {
      assert.ok(gap(0) > 3 * SHUT, `open while filling, ${gap(0)}`);
      assert.ok(gap(1) > 3 * SHUT);
      for (const t of [2, 2.2, 2.5, 3, 3.3]) {
        assert.ok(gap(t) < SHUT, `shut at ${t}, ${gap(t)}`);
      }
    }
    const [shut] = span((t) => mitralCut(t) < SHUT);
    const [open, last] = span((t) => aortic(t) > SHUT);
    assert.ok(shut <= 2 && open > 2, `${shut}, then ${open}`);
    assert.ok(aortic(3) > 6 * SHUT, "wide open once they have squeezed");
    // And back: the artery's shuts before the other opens.
    const [, until] = span((t) => mitralCut(t) < SHUT);
    assert.ok(last < 3.5 && until >= last, `${last}, then ${until}`);
    // No two valves of one side are ever open at once.
    for (const t of times) {
      assert.ok(
        Math.min(aortic(t), mitralCut(t)) < SHUT,
        `both are open at ${t}`,
      );
    }
  });

  /** Where a line down the figure at `x` crosses a piece's outlines. */
  const crossings = (loops: readonly (readonly Vec[])[], x: number) =>
    loops.flatMap((l) =>
      l.flatMap(([ax, ay], i) => {
        const [bx, by] = l[(i + 1) % l.length]!;
        return ax > x === bx > x
          ? []
          : [ay + ((by - ay) * (x - ax)) / (bx - ax)];
      }),
    );
  /** Half a millimeter: less than two outlines drawn side by side. */
  const HAIR = 5;
  /** Counts at which the valves into the ventricles hold. */
  const HELD = [2.1, 2.25, 2.4, 2.5, 2.6, 2.75, 2.9, 3, 3.15, 3.3];

  /**
   * How far below its ring a valve's leaflets first meet: the highest
   * place they touch, from the line between their hinges, the ends of them
   * farthest from each other.
   */
  const meetsBelow = (m: FigureMotion, t: number, layer: "d" | "section") => {
    const two = piecesAt(m, "mitral_valve", t, layer);
    return depthOf(two.slice(-2).map((p) => denseOf(p[0]!)));
  };
  const denseOf = (l: readonly Vec[]) =>
    l.flatMap((p, i): Vec[] => {
      const q = l[(i + 1) % l.length]!;
      const n = Math.max(
        1,
        Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3),
      );
      return Array.from({ length: n }, (_, k) => [
        p[0] + ((q[0] - p[0]) * k) / n,
        p[1] + ((q[1] - p[1]) * k) / n,
      ]);
    });
  const depthOf = (two: readonly Vec[][]) => {
    const [a, b] = two.toSorted(
      (p, q) => Math.min(...p.map(([x]) => x)) - Math.min(...q.map(([x]) => x)),
    ) as [Vec[], Vec[]];
    const p = a.reduce((u, v) => (v[0] < u[0] ? v : u));
    const q = b.reduce((u, v) => (v[0] > u[0] ? v : u));
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const below = ([x, y]: Vec) =>
      ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / long;
    const touching = a.filter((u) =>
      b.some((v) => Math.hypot(u[0] - v[0], u[1] - v[1]) < SHUT),
    );
    return Math.min(...touching.map(below));
  };

  void test("keeps the shut leaflets meeting near their ring as it narrows", () => {
    const depth = (key: string, t: number) =>
      depthOf(
        piecesAt(chambers, key, t)
          .slice(-2)
          .map((p) => denseOf(p[0]!)),
      );
    for (const key of ["tricuspid_valve", "mitral_valve"]) {
      for (const t of HELD) {
        const [then, now] = [depth(key, 2), depth(key, t)];
        assert.ok(now < then + 3, `${key} at ${t}: ${now}, from ${then}`);
      }
    }
    for (const t of HELD) {
      const [then, now] = [2, t].map((c) => meetsBelow(left, c, "section"));
      assert.ok(now! < then! + 3, `the left side's at ${t}: ${now}, ${then}`);
    }
  });

  void test("lets nothing show between a shut valve's leaflets and the curtain behind", () => {
    for (const key of ["tricuspid_valve", "mitral_valve"]) {
      for (const t of [2, ...HELD]) {
        // The curtain is drawn first, behind the leaflets.
        const pieces = piecesAt(chambers, key, t);
        const xs = pieces.flat(2).map(([x]) => x);
        for (let x = Math.min(...xs) + 4; x < Math.max(...xs) - 4; x += 3) {
          // What of this line each piece covers, from the top down.
          const runs = pieces
            .flatMap((loops, piece) => {
              const ys = crossings(loops, x).toSorted((a, b) => a - b);
              return ys.flatMap((from, i) =>
                i % 2 === 0 ? [{ from, to: ys[i + 1]!, piece }] : [],
              );
            })
            .toSorted((a, b) => a.from - b.from);
          let last = runs[0]!;
          for (const run of runs) {
            if ((run.piece === 0) !== (last.piece === 0)) {
              const gap = run.from - last.to;
              assert.ok(
                gap < HAIR,
                `${key} at ${t} shows ${gap} pixels through at ${x}`,
              );
            }
            if (run.to > last.to) last = run;
          }
        }
      }
    }
  });

  void test("shuts the mitral and the tricuspid valve together", () => {
    const shut = [tricuspid, mitral].map(
      (gap) => span((t) => gap(t) < SHUT)[0],
    );
    assert.ok(Math.abs(shut[0]! - shut[1]!) <= 0.2, shut.join(" and "));
  });

  void test("thickens the wall that squeezes, and loses none of it", () => {
    const wall = (t: number) =>
      areaOf(piecesAt(chambers, "left_ventricle", t, "section").flat());
    // A cut wall keeps its area but for what its ring's shrinking adds.
    assert.ok(wall(3) > 0.9 * wall(2) && wall(3) < 1.25 * wall(2));
  });

  void test("carries the valves' floor toward a tip that holds still", () => {
    const lowest = (t: number) =>
      Math.max(
        ...piecesAt(chambers, "left_ventricle", t, "section")
          .flat(2)
          .map(([, y]) => y),
      );
    assert.ok(Math.abs(lowest(3) - lowest(2)) < 25);
    const floor = (t: number) => {
      const ys = piecesAt(chambers, "mitral_valve", t)
        .flat(2)
        .map(([, y]) => y);
      return Math.min(...ys);
    };
    assert.ok(floor(3) - floor(2) > 100);
  });
});

void suite("a breath", () => {
  const { body } = figure("chest_inside");
  const motion = body.motion!;
  const at = (key: string, t: number, layer: "d" | "section" = "d") =>
    piecesAt(motion, key, t, layer).flat();
  const points = (key: string, t: number, layer: "d" | "section" = "d") =>
    at(key, t, layer).flat();
  const middle = body.width / 2;
  const SIDES = [
    { lung: "right_lung", on: ([x]: Vec) => x < middle },
    { lung: "left_lung", on: ([x]: Vec) => x > middle },
  ];
  const IN = [0, 0.25, 0.5, 0.75, 1];
  const rising = (xs: readonly number[]) =>
    xs.every((x, i) => i === 0 || x > xs[i - 1]!);

  void test("fills both lungs as it goes in, and empties them as it goes out", () => {
    for (const { lung } of SIDES) {
      const room = (t: number) => areaOf(at(lung, t));
      assert.ok(rising(IN.map(room)), lung);
      assert.ok(room(1) > 1.2 * room(0), `${lung} ${room(1) / room(0)}`);
      for (const t of IN) {
        assert.ok(Math.abs(room(2 - t) - room(t)) < 0.01 * room(0));
      }
    }
  });

  void test("draws the diaphragm down, and the ribs up and out, at once", () => {
    for (const { lung, on } of SIDES) {
      const dome = (t: number) =>
        Math.min(
          ...points("diaphragm", t, "section")
            .filter(on)
            // The dome itself, not the middle the heart lies on.
            .filter(([x]) => Math.abs(x - middle) > 0.14 * body.width)
            .map(([, y]) => y),
        );
      const cuts = (t: number) => points("ribs", t, "section").filter(on);
      const mean = (xs: readonly number[]) =>
        xs.reduce((a, b) => a + b, 0) / xs.length;
      const height = (t: number) => -mean(cuts(t).map(([, y]) => y));
      const wide = (t: number) =>
        Math.max(...cuts(t).map(([x]) => Math.abs(x - middle)));
      for (const [of, what] of [
        [dome, "diaphragm"],
        [height, "ribs' height"],
        [wide, "ribs' width"],
      ] as const) {
        assert.ok(rising(IN.map(of)), `${lung}'s ${what}`);
      }
    }
  });

  void test("keeps each lung on the diaphragm and inside the ribs", () => {
    for (const t of IN) {
      const ribs = points("ribs", t, "section");
      const muscle = at("diaphragm", t, "section");
      for (const { lung, on } of SIDES) {
        const edge = at(lung, t);
        const out = ([x]: Vec) => Math.abs(x - middle);
        assert.ok(
          Math.max(...edge.flat().map(out)) <
            Math.max(...ribs.filter(on).map(out)),
          `${lung} is past the ribs at ${t}`,
        );
        // Over the dome, its edge and the muscle's lie as near as at rest.
        const x = middle + (lung === "left_lung" ? 1 : -1) * 0.2 * body.width;
        const gap =
          Math.min(...crossings(muscle, x)) - Math.max(...crossings(edge, x));
        assert.ok(Math.abs(gap) < 16, `${lung} at ${t}: ${gap}`);
      }
    }
  });

  void test("leaves the spine, and the windpipe where the neck holds it", () => {
    assert.deepEqual(points("spine", 1), points("spine", 0));
    const top = (t: number) =>
      Math.min(...points("airways", t).map(([, y]) => y));
    assert.ok(Math.abs(top(1) - top(0)) < 2);
  });
});

void suite("a swallow", () => {
  const { body } = figure("esophagus");
  const motion = body.motion!;
  const gullet = (t: number) => piecesAt(motion, "esophagus", t).flat();
  /** The food's middle and its two sides. */
  const food = (t: number) => {
    const pts = piecesAt(motion, "food", t).flat(2);
    const [xs, ys] = [pts.map(([x]) => x), pts.map(([, y]) => y)];
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      wide: Math.max(...xs) - Math.min(...xs),
    };
  };
  /** How wide the gullet is at a height. */
  const wide = (t: number, y: number) => {
    const turned = gullet(t).map((l) => l.map(([a, b]): Vec => [b, a]));
    const xs = crossings(turned, y);
    return Math.max(...xs) - Math.min(...xs);
  };
  const GOING = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];

  void test("takes the food down, with the gullet wide round it and tight behind it", () => {
    for (const t of GOING) {
      const { y, wide: lump } = food(t);
      assert.ok(wide(t, y) > lump, `it is round the food at ${t}`);
      assert.ok(wide(t, y) > 1.35 * wide(0, y), `it opens at ${t}`);
      // Ahead of the food it has done nothing yet.
      const ahead = y + 0.09 * body.height;
      assert.ok(Math.abs(wide(t, ahead) - wide(0, ahead)) < 3);
    }
    for (const t of GOING.slice(1)) {
      const y = food(t).y - 0.085 * body.height;
      assert.ok(wide(t, y) < 0.65 * wide(0, y), `it is tight behind at ${t}`);
    }
    const ys = [0, 0.5, ...GOING, 3, 4].map((t) => food(t).y);
    assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1]!));
  });

  void test("carries the food, which is no part of the body, and draws it like one", () => {
    const { parts } = figure("esophagus");
    assert.ok(parts.every((p) => p.key !== "food"));
    const keys = (props: Record<string, unknown>) =>
      draw({ figure: "esophagus", ...props }).marks.map((m) => m.key);
    for (const swallow of [0, 2]) {
      assert.ok(keys({ swallow }).some((k) => k.includes("food")));
      assert.ok(
        keys({ swallow, hide: ["food"] }).every((k) => !k.includes("food")),
      );
    }
  });

  void test("is over once the food is in the stomach, and stays so", () => {
    const box = markBox(
      draw({ figure: "esophagus" }).marks.find((m) =>
        m.key.includes("stomach"),
      )!,
    );
    assert.ok(box.x1 > box.x0);
    for (const name of ["esophagus", "digestive_system"]) {
      const at = (swallow: number) => draw({ figure: name, swallow }).marks;
      assert.deepEqual(at(9), at(4), name);
      assert.deepEqual(
        piecesAt(figure(name).body.motion!, "esophagus", 4),
        piecesAt(figure(name).body.motion!, "esophagus", 0),
        name,
      );
    }
  });
});

void suite("a bend", () => {
  const SIDES = ["right", "left"] as const;
  const drawing = (name: string, side: (typeof SIDES)[number]) => {
    const { body } = figure(name);
    return side === "left" ? body.left! : body;
  };
  const outline = (motion: FigureMotion, key: string, t: number) =>
    piecesAt(motion, key, t).flat(2);
  const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  /** How far a bone has turned from one count to another, in degrees. */
  const turned = (motion: FigureMotion, key: string, a: number, b: number) => {
    const [was, now] = [a, b].map((t) => outline(motion, key, t));
    let [i, j] = [0, 0];
    was!.forEach((p, k) =>
      was!.forEach((q, l) => {
        if (dist(p, q) > dist(was![i]!, was![j]!)) {
          [i, j] = [k, l];
        }
      }),
    );
    const way = (o: readonly Vec[]) =>
      Math.atan2(o[j]![1] - o[i]![1], o[j]![0] - o[i]![0]);
    const by = ((way(now!) - way(was!)) * 180) / Math.PI;
    return ((by + 540) % 360) - 180;
  };
  /** The nearest two outlines come, each with points enough along it. */
  const gap = (motion: FigureMotion, a: string, b: string, t: number) => {
    const dense = (key: string) =>
      piecesAt(motion, key, t)
        .flat()
        .flatMap((l) =>
          l.flatMap((p, i): Vec[] => {
            const q = l[(i + 1) % l.length]!;
            const n = Math.max(1, Math.ceil(dist(p, q) / 4));
            return Array.from({ length: n }, (_, k) => [
              p[0] + ((q[0] - p[0]) * k) / n,
              p[1] + ((q[1] - p[1]) * k) / n,
            ]);
          }),
        );
    const [p, q] = [dense(a), dense(b)];
    return Math.min(...p.map((x) => Math.min(...q.map((y) => dist(x, y)))));
  };
  const JOINTS = [
    { name: "knee_hinge", still: "femur", swings: ["tibia", "fibula"], way: 1 },
    {
      name: "elbow_hinge",
      still: "humerus",
      swings: ["ulna", "radius"],
      way: -1,
    },
  ];
  const COUNTS = Array.from({ length: 9 }, (_, i) => i / 4);

  void test("turns whole bones, as one, on a bone that holds still", () => {
    for (const { name, still, swings } of JOINTS) {
      for (const side of SIDES) {
        const motion = drawing(name, side).motion!;
        for (const { key } of motion.parts) {
          const was = outline(motion, key, 0);
          for (const t of COUNTS) {
            const now = outline(motion, key, t);
            for (let i = 0; i < was.length; i += 7) {
              const [a, b] = [was[i]!, was[(i * 3 + 5) % was.length]!];
              const [c, d] = [now[i]!, now[(i * 3 + 5) % was.length]!];
              assert.ok(
                Math.abs(dist(a, b) - dist(c, d)) < 2,
                `${name} ${side}: ${key} keeps its shape at ${t}`,
              );
            }
          }
        }
        assert.deepEqual(outline(motion, still, 2), outline(motion, still, 0));
        for (const t of COUNTS) {
          const [a, b] = swings.map((key) => turned(motion, key, 0, t));
          assert.ok(Math.abs(a! - b!) < 1, `${name} ${side} at ${t}`);
        }
      }
    }
  });

  void test("bends the way the joint does, further at every step, on each side", () => {
    for (const { name, swings, way } of JOINTS) {
      for (const side of SIDES) {
        const motion = drawing(name, side).motion!;
        const outward = side === "right" ? way : -way;
        for (let i = 1; i < COUNTS.length; i++) {
          const by = turned(motion, swings[0]!, COUNTS[i - 1]!, COUNTS[i]!);
          assert.ok(by * outward > 5, `${name} ${side} at ${COUNTS[i]}`);
        }
        // 2 is past a right angle by as much as a joint bends past one.
        const past = Math.abs(turned(motion, swings[0]!, 1, 2));
        assert.ok(past > 45 && past < 62, `${name} ${side}: ${past}`);
      }
    }
  });

  void test("keeps the bones together all the way", () => {
    for (const { name, still, swings } of JOINTS) {
      for (const side of SIDES) {
        const { motion, width } = drawing(name, side);
        for (const t of COUNTS) {
          const near = gap(motion!, still, swings[0]!, t);
          assert.ok(near < 0.012 * width, `${name} ${side} at ${t}: ${near}`);
        }
      }
    }
  });

  void test("slides the kneecap round the thigh bone's end, behind the shin's turn", () => {
    for (const side of SIDES) {
      const { motion, width } = drawing("knee_hinge", side);
      for (const t of COUNTS) {
        const near = gap(motion!, "patella", "femur", t);
        assert.ok(near < 0.012 * width, `${side} at ${t}: ${near}`);
      }
      const share =
        turned(motion!, "patella", 0, 1) / turned(motion!, "tibia", 0, 1);
      assert.ok(share > 0.6 && share < 0.7, `${side}: ${share}`);
    }
  });

  void test("draws each side's own, in the frame it has at rest", () => {
    for (const { name } of JOINTS) {
      const at = (bend: number) =>
        draw({ figure: name, side: "left", bend }).marks;
      assert.deepEqual(at(5), at(2), name);
      for (const t of COUNTS) {
        const { nodes, marks } = draw({ figure: name, side: "left", bend: t });
        const { box } = nodes.get("f")!;
        for (const m of marks.map(markBox)) {
          assert.ok(
            m.x0 >= box.x0 - 0.02 &&
              m.x1 <= box.x1 + 0.02 &&
              m.y0 >= box.y0 - 0.02 &&
              m.y1 <= box.y1 + 0.02,
            `${name} at ${t}`,
          );
        }
      }
    }
  });
});

void suite("the muscles that move an elbow", () => {
  const { body } = figure("elbow_muscles");
  const motion = body.motion!;
  const COUNTS = Array.from({ length: 9 }, (_, i) => i / 4);
  const FLEXORS = ["biceps_brachii", "brachialis"];
  const TRICEPS = "triceps_brachii";
  const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const loopOf = (key: string, t: number) =>
    piecesAt(motion, key, t)
      .flat()
      .reduce((a, b) => (b.length > a.length ? b : a));
  /** A muscle's length: half the way round it, its two long sides. */
  const long = (key: string, t: number) => {
    const l = loopOf(key, t);
    return l.reduce((s, p, i) => s + dist(p, l[(i + 1) % l.length]!), 0) / 2;
  };
  /** Its breadth, on the whole. */
  const broad = (key: string, t: number) =>
    areaOf([loopOf(key, t)]) / long(key, t);
  /** The points of it that lie lowest or highest at rest, at a count. */
  const end = (key: string, which: "top" | "low", t: number) => {
    const rest = loopOf(key, 0).map(([, y]) => y);
    const y = which === "top" ? Math.min(...rest) : Math.max(...rest);
    return loopOf(key, t)[rest.indexOf(y)]!;
  };

  void test("shortens what pulls and draws out what it pulls against, at every step", () => {
    for (let i = 1; i < COUNTS.length; i++) {
      const [a, b] = [COUNTS[i - 1]!, COUNTS[i]!];
      for (const key of FLEXORS) {
        assert.ok(long(key, b) < long(key, a) - 2, `${key} at ${b}`);
        assert.ok(broad(key, b) > broad(key, a), `${key} thickens at ${b}`);
      }
      assert.ok(long(TRICEPS, b) > long(TRICEPS, a) + 2, `triceps at ${b}`);
      assert.ok(broad(TRICEPS, b) < broad(TRICEPS, a), `triceps thins at ${b}`);
    }
  });

  void test("holds each muscle's volume", () => {
    // In slices down it, by the points its two sides have at each height at
    // rest. As deep as it is broad, each slice holds its length by its
    // breadth twice, the breadth taken square to the muscle's own line.
    const holds = (key: string, t: number) => {
      const [rest, now] = [loopOf(key, 0), loopOf(key, t)];
      const ys = rest.map(([, y]) => y);
      const [top, low] = [Math.min(...ys), Math.max(...ys)];
      const slices = Array.from({ length: 30 }, (_, i) => {
        const y = top + ((low - top) * (i + 2)) / 33;
        const near = rest
          .map((p, k) => ({ x: p[0], k, off: Math.abs(p[1] - y) }))
          .filter(({ off }) => off < 14)
          .toSorted((a, b) => a.x - b.x);
        const [a, b] = [now[near[0]!.k]!, now[near.at(-1)!.k]!];
        return {
          at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec,
          over: [b[0] - a[0], b[1] - a[1]] as Vec,
        };
      });
      return slices.slice(1).reduce((v, s, i) => {
        const last = slices[i]!;
        const [x, y] = [s.at[0] - last.at[0], s.at[1] - last.at[1]];
        const down = Math.hypot(x, y);
        const breadth = [s, last].reduce(
          (w, { over }) => w + Math.abs(over[0] * y - over[1] * x) / down / 2,
          0,
        );
        return v + down * breadth ** 2;
      }, 0);
    };
    for (const key of [...FLEXORS, TRICEPS]) {
      for (const t of COUNTS) {
        const share = holds(key, t) / holds(key, 0);
        assert.ok(Math.abs(share - 1) < 0.05, `${key} at ${t}: ${share}`);
      }
    }
  });

  void test("keeps each fixed to its bones, as they were at rest", () => {
    const beside = (key: string, p: Vec, t: number) => {
      const [was, now] = [0, t].map((c) => loopOf(key, c));
      let at = 0;
      was!.forEach((q, i) => {
        if (dist(q, p) < dist(was![at]!, p)) {
          at = i;
        }
      });
      return now![at]!;
    };
    for (const [key, bone] of [
      ["biceps_brachii", "radius"],
      ["brachialis", "ulna"],
      [TRICEPS, "ulna"],
    ] as const) {
      const [top, low] = [end(key, "top", 0), end(key, "low", 0)];
      const rest = dist(low, beside(bone, low, 0));
      for (const t of COUNTS) {
        assert.ok(dist(end(key, "top", t), top) < 12, `${key}'s top at ${t}`);
        const far = dist(end(key, "low", t), beside(bone, low, t));
        assert.ok(Math.abs(far - rest) < 12, `${key} at ${t}: ${far}, ${rest}`);
      }
    }
  });

  void test("stays in the frame it has at rest", () => {
    for (const t of COUNTS) {
      const { nodes, marks } = draw({ figure: "elbow_muscles", bend: t });
      const { box } = nodes.get("f")!;
      for (const m of marks.map(markBox)) {
        assert.ok(
          m.x0 >= box.x0 - 0.02 &&
            m.x1 <= box.x1 + 0.02 &&
            m.y0 >= box.y0 - 0.02 &&
            m.y1 <= box.y1 + 0.02,
          `at ${t}`,
        );
      }
    }
  });
});

void suite("an eye that focuses", () => {
  const { body } = figure("eye_focus");
  const motion = body.motion!;
  const COUNTS = Array.from({ length: 9 }, (_, i) => i / 4);
  const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const biggest = (loops: Vec[][]) =>
    loops.reduce((a, b) => (areaOf([b]) > areaOf([a]) ? b : a));
  const lens = (t: number) => {
    const loop = biggest(piecesAt(motion, "lens", t, "section").flat());
    const [xs, ys] = [loop.map(([x]) => x), loop.map(([, y]) => y)];
    const [front, back] = [Math.min(...xs), Math.max(...xs)];
    const [top, low] = [Math.min(...ys), Math.max(...ys)];
    return {
      loop,
      front,
      back,
      top,
      low,
      thick: back - front,
      tall: low - top,
    };
  };
  const axis = (lens(0).top + lens(0).low) / 2;
  /** How far apart the ciliary muscle's two cut faces stand, across the eye. */
  const ring = (t: number) => {
    const ys = piecesAt(motion, "ciliary_body", t, "section")
      .flat(2)
      .map(([, y]) => y);
    return (
      Math.min(...ys.filter((y) => y > axis)) -
      Math.max(...ys.filter((y) => y < axis))
    );
  };
  /**
   * Each fiber's length along its middle, and straight from end to end:
   * its middle by the points its two sides have at each step along it at
   * rest.
   */
  const fibers = (t: number) =>
    motion.parts
      .find((p) => p.key === "zonule")!
      .pieces!.flatMap((q) =>
        q.d.map((enc) => {
          const rest = posed(posesAt(motion, 0)[q.warp]!, enc);
          const now = posed(posesAt(motion, t)[q.warp]!, enc);
          let [a, b] = [rest[0]!, rest[0]!];
          for (const p of rest) {
            for (const r of rest) {
              if (dist(p, r) > dist(a, b)) {
                [a, b] = [p, r];
              }
            }
          }
          const long = dist(a, b);
          const way: Vec = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
          const along = (p: Vec) =>
            (p[0] - a[0]) * way[0] + (p[1] - a[1]) * way[1];
          const aside = (p: Vec) =>
            (p[0] - a[0]) * way[1] - (p[1] - a[1]) * way[0];
          const middle = Array.from({ length: 17 }, (_, i): Vec => {
            const near = rest
              .map((p, k) => ({
                k,
                off: Math.abs(along(p) - (long * (i + 1)) / 18),
                side: aside(p),
              }))
              .filter(({ off }) => off < 2.5)
              .toSorted((u, v) => u.side - v.side);
            const [u, v] = [now[near[0]!.k]!, now[near.at(-1)!.k]!];
            return [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
          });
          return {
            along: middle
              .slice(1)
              .reduce((s, p, i) => s + dist(p, middle[i]!), 0),
            straight: dist(middle[0]!, middle.at(-1)!),
          };
        }),
      );

  void test("tightens the muscle first, and its ring closes in", () => {
    for (const [a, b] of [
      [0, 0.5],
      [0.5, 1],
    ] as const) {
      assert.ok(ring(b) < ring(a) - 4, `the ring at ${b}`);
    }
    assert.ok(Math.abs(ring(2) - ring(1)) < 2, "it is tight by 1");
  });

  void test("then the fibers are slack: as long as they were, over less of a gap", () => {
    // The shortest are some forty pixels long and bend back on themselves,
    // and are measured here no closer than a tenth.
    const [far, tight] = [fibers(0), fibers(1)];
    assert.ok(far.length >= 2);
    far.forEach((f, i) => {
      const t = tight[i]!;
      assert.ok(
        t.straight < 0.97 * f.straight,
        `fiber ${i} is slack: ${t.straight}, ${f.straight}`,
      );
      assert.ok(Math.abs(t.along / f.along - 1) < 0.1, `fiber ${i} is as long`);
    });
  });

  void test("only then lets the lens round up, its front going forward", () => {
    for (const t of COUNTS.filter((c) => c <= 1)) {
      assert.ok(Math.abs(lens(t).thick - lens(0).thick) < 1, `at ${t}`);
      assert.ok(Math.abs(lens(t).tall - lens(0).tall) < 1, `at ${t}`);
    }
    for (const [a, b] of [
      [1, 1.5],
      [1.5, 2],
    ] as const) {
      assert.ok(lens(b).thick > lens(a).thick + 10, `thicker at ${b}`);
      assert.ok(lens(b).tall < lens(a).tall - 5, `narrower at ${b}`);
    }
    const [far, near] = [lens(0), lens(2)];
    assert.ok(far.front - near.front > 2 * (near.back - far.back));
  });

  void test("holds the lens's volume", () => {
    // Round its axis, it holds its thickness by its breadth twice.
    const holds = (t: number) => lens(t).thick * lens(t).tall ** 2;
    for (const t of COUNTS) {
      const share = holds(t) / holds(0);
      assert.ok(Math.abs(share - 1) < 0.02, `at ${t}: ${share}`);
    }
  });

  void test("moves nothing of the eye's wall", () => {
    for (const { key, pieces } of motion.parts) {
      if (["cornea", "limbus", "sclera", "conjunctiva"].includes(key)) {
        for (const t of pieces === undefined ? [] : [1, 2]) {
          assert.deepEqual(
            piecesAt(motion, key, t),
            piecesAt(motion, key, 0),
            key,
          );
        }
      }
    }
  });
});

void suite("a pupil", () => {
  const { body } = figure("eye_pupil");
  const motion = body.motion!;
  const across = (key: string, t: number) => {
    const xs = piecesAt(motion, key, t)
      .flat(2)
      .map(([x]) => x);
    return Math.max(...xs) - Math.min(...xs);
  };

  void test("opens from bright light to the dark, and the iris keeps its rim", () => {
    const COUNTS = [0, 0.25, 0.5, 0.75, 1];
    COUNTS.slice(1).forEach((t, i) =>
      assert.ok(across("pupil", t) > across("pupil", COUNTS[i]!) + 10, `${t}`),
    );
    assert.ok(across("pupil", 1) > 2 * across("pupil", 0));
    for (const t of COUNTS) {
      assert.ok(Math.abs(across("iris", t) - across("iris", 0)) < 3);
      assert.ok(across("pupil", t) < 0.85 * across("iris", t));
    }
  });
});

void suite("making urine", () => {
  const { body } = figure("nephron");
  const motion = body.motion!;
  const tubes = body.parts.flatMap((p) => p.d.map((enc) => decodeLoop(enc)));
  const inside = ([x, y]: Vec, loop: readonly Vec[]) =>
    loop.reduce((within, [ax, ay], i) => {
      const [bx, by] = loop[(i + 1) % loop.length]!;
      return ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)
        ? !within
        : within;
    }, false);
  /** The middles of the dots of water or of salt, at a count. */
  const dots = (key: string, count: number): Vec[] =>
    flowed(
      motion,
      motion.flows!.find((f) => f.key === key)!,
      count,
    ).map((loop): Vec => [
      loop.reduce((s, [x]) => s + x, 0) / loop.length,
      loop.reduce((s, [, y]) => s + y, 0) / loop.length,
    ]);
  const left = (key: string, count: number) =>
    dots(key, count).filter((p) => tubes.some((l) => inside(p, l))).length;
  const COUNTS = [1, 2, 3, 4, 5, 6];

  void test("filters 120 dots of water and leaves one, taking back what each stretch does", () => {
    assert.deepEqual(
      COUNTS.map((c) => left("water", c)),
      [120, 40, 22, 22, 12, 1],
    );
    assert.deepEqual(
      COUNTS.map((c) => left("salt", c)),
      [20, 7, 7, 2, 1, 0],
    );
  });

  void test("loses none: what is taken back stays beside the wall, apart from the rest", () => {
    for (const count of COUNTS) {
      assert.equal(dots("water", count).length, 120);
      assert.equal(dots("salt", count).length, 20);
    }
    const out = [...dots("water", 6), ...dots("salt", 6)].filter(
      (p) => !tubes.some((l) => inside(p, l)),
    );
    assert.equal(out.length, 139);
    out.forEach((p, i) => {
      for (const q of out.slice(i + 1)) {
        assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 12);
      }
    });
  });

  void test("takes no water back from the limb going up, and no salt from the one going down", () => {
    for (let i = 0; i <= 10; i++) {
      assert.equal(left("salt", 2 + i / 10), 7);
      assert.equal(left("water", 3 + i / 10), 22);
    }
  });

  void test("only ever takes back, from the first filtered to the last", () => {
    for (const key of ["water", "salt"]) {
      const counts = Array.from({ length: 51 }, (_, i) =>
        left(key, 1 + i / 10),
      );
      assert.ok(
        counts.every((n, i) => i === 0 || n <= counts[i - 1]!),
        `${key}: ${counts.join(" ")}`,
      );
    }
  });

  void test("draws the water and the salt as parts, and nothing of them at rest", () => {
    const keys = (props: Record<string, unknown>) =>
      draw({ figure: "nephron", ...props })
        .marks.map((m) => m.key)
        .filter((k) => /water|salt/.test(k));
    assert.deepEqual(keys({}), []);
    assert.ok(keys({ urine: 2 }).some((k) => k.includes("water")));
    assert.ok(
      keys({ urine: 2, hide: ["water"] }).every((k) => k.includes("salt")),
    );
    assert.deepEqual(
      draw({ figure: "nephron", urine: 9 }).marks,
      draw({ figure: "nephron", urine: 6 }).marks,
    );
  });
});

void suite("a meal in the stomach", () => {
  const { body } = figure("stomach");
  const motion = body.motion!;
  const food = motion.flows![0]!;
  const inside = ([x, y]: Vec, loop: readonly Vec[]) =>
    loop.reduce((within, [ax, ay], i) => {
      const [bx, by] = loop[(i + 1) % loop.length]!;
      return ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)
        ? !within
        : within;
    }, false);
  const dots = (count: number): Vec[] =>
    flowed(motion, food, count).map((loop): Vec => [
      loop.reduce((s, [x]) => s + x, 0) / loop.length,
      loop.reduce((s, [, y]) => s + y, 0) / loop.length,
    ]);
  const outline = (key: string, count: number) =>
    piecesAt(motion, key, count).flat(2);
  const within = (key: string, count: number) =>
    dots(count).filter((p) => inside(p, outline(key, count)));
  /** How narrow a part is at its narrowest, of its width at rest, over points of it. */
  const areaIn = (key: string, count: number) =>
    areaOf(piecesAt(motion, key, count).flat());

  void test("lets one dot of the 80 through to a wave, and keeps the rest", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 7].map((c) => within("stomach", c).length),
      [80, 79, 78, 77, 77, 77, 77],
    );
    for (const count of [2, 3, 4, 5, 6, 7]) {
      assert.equal(dots(count).length, 80);
    }
  });

  void test("holds the food inside the walls as they squeeze it", () => {
    for (let i = 0; i <= 72; i++) {
      const count = 1 + i / 12;
      const out = dots(count).filter(
        (p) =>
          !inside(p, outline("stomach", count)) &&
          !inside(p, outline("duodenum", count)),
      );
      assert.deepEqual(out, [], `at ${count}`);
    }
  });

  void test("squeezes harder by the way out than where the wave starts", () => {
    const rest = areaIn("stomach", 0);
    for (const wave of [1, 2, 3]) {
      assert.ok(areaIn("stomach", wave + 0.35) < 0.97 * rest);
      assert.ok(Math.abs(areaIn("stomach", wave) / rest - 1) < 0.005);
    }
    // The stomach narrows to under half at the pylorus's side of it.
    const narrowest = (count: number) => {
      const rest0 = outline("stomach", 0);
      const now = outline("stomach", count);
      const x0 = Math.min(...rest0.map(([x]) => x));
      const strip = (pts: readonly Vec[]) => {
        const ys = pts.filter((_, i) => {
          const [x] = rest0[i]!;
          return x > x0 + 70 && x < x0 + 130;
        });
        return (
          Math.max(...ys.map(([, y]) => y)) - Math.min(...ys.map(([, y]) => y))
        );
      };
      return strip(now) / strip(rest0);
    };
    assert.ok(Math.min(narrowest(1.6), narrowest(1.65), narrowest(1.7)) < 0.6);
  });

  void test("shoves what came through on and back, and only the last wave takes it away", () => {
    const at = (count: number) => {
      const here = within("duodenum", count).filter(
        (p) => !inside(p, outline("stomach", count)),
      );
      assert.equal(here.length, 3);
      return here;
    };
    const moved = (a: number, b: number) =>
      at(a).map(([x, y], i) => Math.hypot(x - at(b)[i]![0], y - at(b)[i]![1]));
    assert.ok(Math.min(...moved(4, 5)) > 60);
    assert.ok(Math.max(...moved(4, 6)) < 4);
    const end = body.parts.find((p) => p.key === "duodenum")!;
    const far = Math.max(...decodeLoop(end.d[0]!).map(([x]) => x));
    assert.ok(at(7).every(([x]) => far - x < 130));
  });
});

void suite("hormones the brain calls for", () => {
  /** One dot: where it is, how wide, and which of a part's shapes hold it. */
  const holds = ([x, y]: Vec, loop: readonly Vec[]) =>
    loop.reduce((within, [ax, ay], i) => {
      const [bx, by] = loop[(i + 1) % loop.length]!;
      return ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)
        ? !within
        : within;
    }, false);
  const of = (name: string) => {
    const { body } = figure(name);
    const motion = body.motion!;
    const dots = (key: string, count: number) =>
      motion
        .flows!.filter((f) => f.key === key)
        .flatMap((f) => flowed(motion, f, count))
        .map((loop) => {
          const xs = loop.map(([x]) => x);
          const ys = loop.map(([, y]) => y);
          return {
            at: [
              (Math.min(...xs) + Math.max(...xs)) / 2,
              (Math.min(...ys) + Math.max(...ys)) / 2,
            ] as Vec,
            r: (Math.max(...xs) - Math.min(...xs)) / 2,
          };
        });
    const loops = (key: string) =>
      body.parts.find((p) => p.key === key)!.d.map((l) => decodeLoop(l));
    const box = (key: string) => {
      const pts = loops(key).flat();
      const xs = pts.map(([x]) => x);
      const ys = pts.map(([, y]) => y);
      return {
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        y0: Math.min(...ys),
        y1: Math.max(...ys),
      };
    };
    return { body, motion, dots, loops, box };
  };

  /**
   * What is on its way at each count, from which part to which, and how
   * many dots of it are drawn.
   */
  type Going = readonly [
    key: string,
    from: string,
    to: readonly string[],
    n: number,
  ];
  const STRESS: readonly (readonly Going[])[] = [
    [["crh", "hypothalamus", ["pituitary_gland"], 4]],
    [["acth", "pituitary_gland", ["adrenal_glands"], 8]],
    [["cortisol", "adrenal_glands", ["hypothalamus", "pituitary_gland"], 18]],
    [
      ["cortisol", "adrenal_glands", ["hypothalamus", "pituitary_gland"], 14],
      ["crh", "hypothalamus", ["pituitary_gland"], 1],
      ["acth", "pituitary_gland", ["adrenal_glands"], 2],
    ],
  ];
  const BRAIN = ["hypothalamus", "pituitary_gland"];
  const THYROID: readonly (readonly Going[])[] = [
    [["trh", "hypothalamus", ["pituitary_gland"], 4]],
    [["tsh", "pituitary_gland", ["thyroid_gland"], 6]],
    [["t4", "thyroid_gland", BRAIN, 14]],
    [
      ["t4", "thyroid_gland", BRAIN, 10],
      ["trh", "hypothalamus", ["pituitary_gland"], 1],
      ["tsh", "pituitary_gland", ["thyroid_gland"], 2],
    ],
    [
      ["t4", "thyroid_gland", BRAIN, 2],
      ["trh", "hypothalamus", ["pituitary_gland"], 5],
      ["tsh", "pituitary_gland", ["thyroid_gland"], 8],
    ],
    [
      ["t4", "thyroid_gland", BRAIN, 2],
      ["trh", "hypothalamus", ["pituitary_gland"], 1],
      ["tsh", "pituitary_gland", ["thyroid_gland"], 2],
    ],
  ];

  for (const [name, counts, keys] of [
    ["stress_hormones", STRESS, ["crh", "acth", "cortisol"]],
    ["thyroid_hormones", THYROID, ["trh", "tsh", "t4", "t4_pill"]],
  ] as const) {
    const f = of(name);
    void test(`${name}: at every whole count what was sent is on its way, from its gland to the one it acts on`, () => {
      assert.equal(f.motion.to, counts.length);
      for (const [i, going] of counts.entries()) {
        const count = i + 1;
        for (const key of keys.filter((k) => k !== "t4_pill")) {
          const here = going.find(([k]) => k === key);
          const dots = f.dots(key, count);
          assert.equal(dots.length, here?.[3] ?? 0, `${key} at ${count}`);
          if (here === undefined) {
            continue;
          }
          const [from, ...to] = [here[1], ...here[2]].map((k) => f.box(k));
          const ys = [from!, ...to].flatMap((b) => [b.y0, b.y1]);
          for (const { at } of dots) {
            assert.ok(
              at[1] > Math.min(...ys) && at[1] < Math.max(...ys),
              `${key} at ${count} is between the two`,
            );
          }
          // One at least is out of both: on the way, not in a gland.
          const out = dots.filter(
            ({ at }) =>
              ![here[1], ...here[2]].some((k) =>
                f.loops(k).some((l) => holds(at, l)),
              ),
          );
          assert.ok(out.length > 0, `${key} at ${count} is on its way`);
        }
      }
    });

    void test(`${name}: no two dots lie on one another at a whole count, and all are in the frame`, () => {
      for (let count = 1; count <= counts.length; count++) {
        const all = keys.flatMap((k) => f.dots(k, count));
        all.forEach((p, i) => {
          assert.ok(p.at[0] > p.r && p.at[0] < f.body.width - p.r);
          assert.ok(p.at[1] > p.r && p.at[1] < f.body.height - p.r);
          for (const q of all.slice(i + 1)) {
            const apart = Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]);
            assert.ok(
              apart > p.r + q.r,
              `${count}: ${p.at.join(" ")} and ${q.at.join(" ")}`,
            );
          }
        });
      }
    });

    void test(`${name}: the stalk joins the hypothalamus and the pituitary gland, with no gap at either end`, () => {
      const [stalk, above, below] = [
        "pituitary_stalk",
        "hypothalamus",
        "pituitary_gland",
      ].map((k) => f.box(k));
      assert.equal(f.loops("pituitary_stalk").length, 1, "it is one piece");
      assert.ok(stalk!.y0 <= above!.y1 + 1, "it meets the hypothalamus");
      assert.ok(stalk!.y1 >= below!.y0 - 1, "it meets the pituitary gland");
      assert.ok(stalk!.x0 > below!.x0 && stalk!.x1 < below!.x1);
    });

    void test(`${name}: the skull and all else is whole, cut by no edge of the frame`, () => {
      for (const { key } of f.body.parts) {
        const b = f.box(key);
        assert.ok(
          b.x0 > 1 &&
            b.y0 > 1 &&
            b.x1 < f.body.width - 1 &&
            b.y1 < f.body.height - 1,
          key,
        );
      }
    });
  }

  void test("their labels lie outside the drawing, and touch nothing", () => {
    for (const [name, prop, counts] of [
      ["stress_hormones", "stress", STRESS],
      ["thyroid_hormones", "thyroid", THYROID],
    ] as const) {
      for (const [i, going] of counts.entries()) {
        const glands = going.flatMap(([, from, to]) => [from, ...to]);
        const f = evaluateScene(
          {
            name: "t",
            nodes: [
              {
                id: "f",
                use: "Anatomy",
                props: {
                  figure: name,
                  size: 3.1,
                  at: [0, 0.45],
                  [prop]: i + 1,
                },
              },
              {
                id: "c",
                use: "Callouts",
                props: {
                  around: "f",
                  open: ["f"],
                  labels: [
                    ...new Set([...glands, ...going.map(([key]) => key)]),
                  ].map((key) => ({
                    to: `f.${key}`,
                    text: key.replaceAll("_", " "),
                  })),
                },
              },
            ],
            params: {},
            camera: {},
          },
          STANDARD_COMPONENTS,
          shaper,
          {
            assets: {
              [name]: { version: versionOf(textOf(name)), sources: [] },
            },
          },
        );
        assert.deepEqual(f.issues.map(formatIssue), [], `${name} at ${i + 1}`);
        const words = f.marks.filter((m) => m.glyph !== undefined);
        assert.ok(words.length > 0);
        const drawn = f.marks.filter((m) => m.node === "f").map(markBox);
        const [x0, x1] = [
          Math.min(...drawn.map((b) => b.x0)),
          Math.max(...drawn.map((b) => b.x1)),
        ];
        for (const word of words) {
          const b = markBox(word);
          assert.ok(b.x1 < x0 || b.x0 > x1, `${name} at ${i + 1}: ${word.key}`);
        }
      }
    }
  });

  void test("both adrenal glands take ACTH and send cortisol", () => {
    const f = of("stress_hormones");
    const middle =
      (f.box("pituitary_stalk").x0 + f.box("pituitary_stalk").x1) / 2;
    const glands = f
      .loops("adrenal_glands")
      .toSorted((a, b) => b.length - a.length)
      .slice(0, 2);
    const reached = (key: string, from: number, to: number) =>
      glands.map((gland) =>
        Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40)
          .flatMap((c) => f.dots(key, c))
          .some(({ at }) => holds(at, gland)),
      );
    assert.deepEqual(reached("acth", 2, 2.6), [true, true]);
    assert.deepEqual(reached("cortisol", 2, 2.6), [true, true]);
    // As many up the one side as up the other, at each count.
    for (const [key, count, each] of [
      ["cortisol", 3, 9],
      ["cortisol", 4, 7],
    ] as const) {
      const left = f.dots(key, count).filter(({ at }) => at[0] < middle);
      assert.equal(left.length, each, `${key} at ${count}`);
      assert.equal(f.dots(key, count).length, 2 * each);
    }
  });

  void test("with the thyroid underactive TSH climbs as T4 falls, and hormone taken as a pill brings it down", () => {
    const f = of("thyroid_hormones");
    const n = (key: string) => [3, 4, 5, 6].map((c) => f.dots(key, c).length);
    const [, well, under, treated] = n("tsh");
    assert.ok(under! > well! && treated! === well!);
    const [, t4, little] = n("t4");
    assert.ok(little! < t4!);
    const pill = n("t4_pill");
    assert.deepEqual(pill.slice(0, 3), [0, 0, 0]);
    assert.ok(pill[3]! + f.dots("t4", 6).length >= t4!);
    // It comes from below the thyroid, not from it.
    const gland = f.box("thyroid_gland");
    const first = f.dots("t4_pill", 5.15);
    assert.ok(first.length > 0);
    assert.ok(first.every(({ at }) => at[1] > gland.y1));
  });
});

/** A flow's dots at a count, by their middles. */
const dotsAt = (name: string, key: string, count: number): Vec[] => {
  const motion = figure(name).body.motion!;
  const flow = motion.flows!.find((f) => f.key === key)!;
  return flowed(motion, flow, count).map((loop): Vec => [
    loop.reduce((s, [x]) => s + x, 0) / loop.length,
    loop.reduce((s, [, y]) => s + y, 0) / loop.length,
  ]);
};

/** How many of a flow's dots are drawn at each count. */
const drawn = (name: string, key: string, counts: readonly number[]) =>
  counts.map((c) => dotsAt(name, key, c).length);

void suite("the gut's microbes", () => {
  const counts = [0, 1, 2, 3, 4, 5, 6];
  const at = (key: string) => drawn("gut_microbiome", key, counts);

  void test("ferment the fiber that comes, and what they make of it goes out", () => {
    assert.deepEqual(at("fiber"), [0, 0, 14, 0, 0, 0, 0]);
    for (const key of ["fatty_acids", "vitamins"]) {
      const [none, one, two, made, out, ...after] = at(key);
      assert.deepEqual([none, one, two, ...after], [0, 0, 0, 0, 0], key);
      assert.ok(made! > 5 && made === out, key);
    }
    assert.deepEqual(at("gut_signals"), [0, 0, 0, 0, 0, 12, 0]);
    assert.deepEqual(at("brain_signals"), [0, 0, 0, 0, 0, 0, 12]);
  });

  void test("live in the colon, but for a few", () => {
    const { body } = figure("gut_microbiome");
    const within = (p: Vec, key: string) =>
      body.parts
        .find((part) => part.key === key)!
        .d.reduce((inside, enc) => {
          const loop = decodeLoop(enc);
          return loop.reduce((is, [ax, ay], i) => {
            const [bx, by] = loop[(i + 1) % loop.length]!;
            return ay > p[1] !== by > p[1] &&
              p[0] < ax + ((bx - ax) * (p[1] - ay)) / (by - ay)
              ? !is
              : is;
          }, inside);
        }, false);
    const microbes = dotsAt("gut_microbiome", "gut_microbes", 1);
    const few = microbes.filter((p) => within(p, "small_intestine"));
    assert.equal(few.length, 4);
    assert.ok(microbes.length > 100);
  });
});

void suite("a clot from the leg to the lung", () => {
  const clot = (count: number) => dotsAt("pulmonary_embolism", "clot", count);

  void test("part of it breaks off and goes up, until it is dissolved", () => {
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5, 6].map((c) => clot(c).length),
      [0, 9, 9, 9, 9, 9, 0],
    );
    const loose = (count: number) => clot(count).slice(0, 4);
    const top = (count: number) => Math.min(...loose(count).map(([, y]) => y));
    assert.ok(top(2) < top(1) && top(3) < top(2));
    for (const count of [2, 3, 4, 5]) {
      assert.deepEqual(clot(count).slice(4), clot(1).slice(4));
    }
  });

  void test("blood reaches the right lung's foot only once it is gone", () => {
    const lowest = (key: string, count: number) =>
      Math.max(...dotsAt("pulmonary_embolism", key, count).map(([, y]) => y));
    const caught = clot(5).slice(0, 4);
    const right = dotsAt("pulmonary_embolism", "blood_to_right_lung", 5);
    for (const [x, y] of right) {
      assert.ok(caught.every(([cx, cy]) => Math.hypot(cx - x, cy - y) > 5));
      assert.ok(caught.some(([cx]) => cx < x));
    }
    assert.ok(
      lowest("blood_to_right_lung", 6) > lowest("blood_to_right_lung", 5) + 20,
    );
  });
});
