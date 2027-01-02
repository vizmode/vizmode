/**
 * Forces, motion and gravity (src/forces.ts, src/force-laws.ts): the
 * closed forms are what the laws give step by step; what is drawn is
 * where they put it at any time; arrows are to their scales, and pairs
 * are equal and opposite; and the numbers written are the published ones.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as L from "../src/force-laws.ts";
import * as F from "../src/forces.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Forces";
type Build = Partial<F.ForceBuild>;
const BASE = {
  push: 4,
  pull: 30,
  height: F.STATION,
  far: 2,
  speed: 6.7,
  stop: 0.1,
} as const;
const elsAt = (b: Build): Element[] => {
  const [shows, step] = [b.shows ?? "keep", b.step ?? 0];
  return F.drawForces({
    ...BASE,
    shows,
    step,
    t: F.TIMES[shows]?.[Math.round(step)] ?? 0,
    ...b,
  });
};
const said = (b: Build): string => [...words(elsAt(b)).values()].join("\n");
const of = (b: Build, ...within: readonly string[]): Mark[] =>
  draw(USE, b).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (b: Build, ...within: readonly string[]): Vec[][] =>
  of(b, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const p of ls.flat()) {
    low = Math.min(low, p[d]);
    high = Math.max(high, p[d]);
  }
  return [low, high];
};
const middle = (ls: readonly (readonly Vec[])[]): Vec => {
  const [x, y] = [span(ls, 0), span(ls, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
/** An arrow drawn: its first line goes from its tail to its head. */
const shaft = (b: Build, ...within: readonly string[]): Vec => {
  const [line] = loops(b, ...within);
  assert.ok(line !== undefined, within.join("/"));
  const [from, to] = [line[0]!, line.at(-1)!];
  return [to[0] - from[0], to[1] - from[1]];
};
const long = (v: Vec): number => Math.hypot(v[0], v[1]);
const close = (a: number, b: number, share: number, what = ""): void =>
  assert.ok(Math.abs(a / b - 1) <= share, `${what} ${a}, not ${b}`);
const near = (a: number, b: number, by: number, what = ""): void =>
  assert.ok(Math.abs(a - b) <= by, `${what} ${a}, not ${b}`);
const STEPS: readonly Build[] = F.FORCE_VIEWS.flatMap((shows) =>
  counts(F.LAST[shows], 1).map((step) => ({ shows, step })),
);

void suite("the laws, against small steps of time", () => {
  /** Walks the law a = force / mass in steps of a ten-thousandth of a second. */
  const walk = (
    fast: number,
    gains: (fast: number) => number,
    t: number,
  ): { far: number; fast: number } => {
    const dt = 1e-4;
    let [x, v] = [0, fast];
    for (let i = 0; i < Math.round(t / dt); i++) {
      const half = v + (gains(v) * dt) / 2;
      x += half * dt;
      v += gains(half) * dt;
    }
    return { far: x, fast: v };
  };

  void test("sliding, pushed and falling through air", () => {
    for (const grip of [0.1, 0.25]) {
      const a = L.slide(10, grip, 3);
      const b = walk(10, () => -grip * L.G, 3);
      near(a.far, b.far, 0.01);
      near(a.fast, b.fast, 0.01);
    }
    // Stopped, it stays where it is.
    near(L.slide(10, 0.8, 9).far, L.stopsIn(10, 0.8), 1e-9);
    assert.equal(L.slide(10, 0.8, 9).fast, 0);
    assert.deepEqual(L.slide(10, 0, 5), { far: 50, fast: 10 });
    for (const most of [F.MOST.person, F.MOST.cat, F.DROPPED.feather]) {
      const a = L.falling(most, 4);
      const b = walk(0, (v) => L.G * (1 - (v / most) * (v / most)), 4);
      close(a.far, b.far, 1e-3, `${most}`);
      close(a.fast, b.fast, 1e-3, `${most}`);
      close(L.fallsBy(most, a.far), 4, 1e-6);
    }
    // With next to no air, air makes no difference.
    close(L.falling(1e5, 3).far, L.falling(Infinity, 3).far, 1e-4);
  });

  void test("the cannon's path obeys gravity at every point, and keeps its energy", () => {
    for (const speed of [3, 5.6, 6.7, 8, 9.4, 11]) {
      const start = L.EARTH.radius + F.PEAK;
      const s = L.shot(F.PEAK, speed);
      // Walk the same shot by Newton's law, and hold it to the path drawn.
      let [x, y, u, v] = [0, start, speed, 0];
      const dt = 0.5;
      const pull = (px: number, py: number): Vec => {
        const r = Math.hypot(px, py);
        return [(-L.EARTH.pull * px) / r ** 3, (-L.EARTH.pull * py) / r ** 3];
      };
      const on: Vec[] = [];
      for (let i = 0; i < 4000; i++) {
        const [a, b] = pull(x, y);
        const [hx, hy] = [u + (a * dt) / 2, v + (b * dt) / 2];
        x += hx * dt;
        y += hy * dt;
        const [c, d] = pull(x, y);
        u = hx + (c * dt) / 2;
        v = hy + (d * dt) / 2;
        if (Math.hypot(x, y) < L.EARTH.radius) {
          break;
        }
        on.push([x, y]);
      }
      for (const p of on.filter((_, i) => i % 200 === 0)) {
        const off = Math.min(
          ...s.path.slice(1).map((q, i) => {
            const o = s.path[i]!;
            const [dx, dy] = [q[0] - o[0], q[1] - o[1]];
            const k = Math.max(
              0,
              Math.min(
                1,
                ((p[0] - o[0]) * dx + (p[1] - o[1]) * dy) / (dx * dx + dy * dy),
              ),
            );
            return Math.hypot(p[0] - o[0] - k * dx, p[1] - o[1] - k * dy);
          }),
        );
        assert.ok(off < 60, `${speed}: ${off} kilometers off`);
      }
    }
    const ends = (v: number): string => L.shot(F.PEAK, v).ends;
    assert.deepEqual([3, 5.6, 6.7, 8, 9.4, 9.6].map(ends), [
      "lands",
      "lands",
      "around",
      "around",
      "around",
      "away",
    ]);
    close(L.aroundAt(F.PEAK), 6.7, 0.01);
    close(L.awayAt(F.PEAK), 9.5, 0.01);
    close(L.aroundAt(F.STATION), 7.7, 0.01);
    close(F.ROUND, 93, 0.01);
  });

  void test("published numbers come out of the laws", () => {
    // NASA: 88.8 percent at some 250 miles; Scientific American's cat.
    near(L.pullAt(402), 0.888, 0.005);
    close(F.MOST.cat, 32.68, 0.01);
    close(L.pullBetween(70, L.EARTH.mass, 6.371e6), 70 * 9.82, 0.002);
    close(L.pullBetween(70, 70, 1), 3.27e-7, 0.01);
    close(1 / (60 * 60), L.pullAt(59 * L.EARTH.radius), 1e-9);
    close(
      (F.ROCKET.thrust - F.ROCKET.weight) / (F.ROCKET.weight / L.G),
      5.2,
      0.02,
    );
    for (const [grip, far] of [
      [F.GRIP.dry, 12.3],
      [F.GRIP.wet, 39.3],
      [F.GRIP.ice, 98.4],
    ] as const) {
      close(L.stopsIn(F.CRASH.speed, grip), far, 0.01);
    }
    // Each stop takes away the same momentum.
    for (const s of [0.02, 0.1, 0.2]) {
      close(L.brought(70, F.CRASH.speed, s).force * s, 972, 0.001);
    }
    close(F.BELTED.force, 11_250, 0.001);
    close(F.UNBELTED.force / F.BELTED.force, 12, 1e-9);
  });
});

void suite("forces, drawn", () => {
  void test("each puck is where its law has it, and its arrows are to scale", () => {
    for (const t of [0.5, 3, 5]) {
      for (const { key, grip } of F.GROUNDS) {
        const b: Build = { t };
        const now = L.slide(F.PUCK.speed, grip, t);
        near(
          middle(loops(b, key, "puck", "top"))[0],
          F.onTrack(now.far),
          0.03,
          key,
        );
        if (now.fast > 0.01) {
          near(
            long(shaft(b, key, "speed")) * F.PUCK_SPEED,
            now.fast,
            0.01,
            key,
          );
        } else {
          assert.equal(of(b, key, "speed").length, 0);
        }
        if (grip > 0 && now.fast > 0.01) {
          const back = shaft(b, key, "friction");
          assert.ok(back[0] < 0);
          near(long(back) * F.PUCK_FORCE, grip * F.PUCK.mass * L.G, 0.01);
        }
      }
    }
  });

  void test("one push on three masses: half the gain for twice the mass", () => {
    const b: Build = { shows: "push", t: 2 };
    for (const mass of F.CARTS) {
      const now = L.pushed(4, mass, 2);
      near(middle(loops(b, `cart${mass}`, "bed"))[0], F.onRail(now.far), 0.01);
      near(long(shaft(b, `cart${mass}`, "pushes")) * F.CART_FORCE, 4, 0.01);
      near(
        long(shaft(b, `cart${mass}`, "speed")) * F.CART_SPEED,
        now.fast,
        0.01,
      );
      assert.equal(now.gains * mass, 4);
    }
  });

  void test("the bend: the change is at right angles to the velocity, and inward", () => {
    for (const t of [0, 1, 4, 9]) {
      const b: Build = { shows: "push", step: 1, t };
      const [v, a] = [shaft(b, "velocity"), shaft(b, "turning")];
      near(v[0] * a[0] + v[1] * a[1], 0, 1e-3);
      const c = middle(loops(b, "lane"));
      const at = middle(loops(b, "carAbove"));
      assert.ok(a[0] * (c[0] - at[0]) + a[1] * (c[1] - at[1]) > 0);
    }
    assert.equal((F.BEND.speed * F.BEND.speed) / F.BEND.half, 5);
  });

  void test("pairs are equal, opposite, and on two things", () => {
    for (const [b, one, other, much, scale] of [
      [{ shows: "pairs" }, "onWall", "onSwimmer", F.WALL_PUSH, F.WALL_FORCE],
      [
        { shows: "pairs", step: 1 },
        "onRocket",
        "onGas",
        F.ROCKET.thrust,
        F.ROCKET_FORCE,
      ],
      [{ shows: "pairs", step: 2 }, "onBook", "onEarth", L.G, F.BOOK_FORCE],
      [
        { shows: "pairs", step: 2 },
        "upOnBook",
        "downOnTable",
        L.G,
        F.BOOK_FORCE,
      ],
      [
        { shows: "pairs", step: 2 },
        "tablePush",
        "bookWeight",
        L.G,
        F.BOOK_FORCE,
      ],
      [
        { shows: "gravity" },
        "earthPullsYou",
        "youPullEarth",
        F.BODY * L.G,
        F.WEIGHT_FORCE,
      ],
    ] as const) {
      const [p, q] = [shaft(b, one), shaft(b, other)];
      near(p[0] + q[0], 0, 1e-3, one);
      near(p[1] + q[1], 0, 1e-3, one);
      close(long(p) * scale, much, 0.01, one);
    }
    assert.match(
      said({ shows: "pairs", step: 2 }),
      /aren't a pair: both are on the book/,
    );
  });

  void test("the hammer and the feather: together without air, apart in it", () => {
    for (const t of [0.4, 0.8, 1]) {
      const b: Build = { shows: "fall", t };
      const low = (side: string, k: string): number =>
        middle(loops(b, side, k, k === "hammer" ? "head" : "vane"))[1];
      const none = low("noAir", "hammer") - low("noAir", "feather");
      const start = {
        ...b,
        t: 0,
      };
      const rest =
        middle(loops(start, "noAir", "hammer", "head"))[1] -
        middle(loops(start, "noAir", "feather", "vane"))[1];
      near(none, rest, 1e-3);
      assert.ok(low("inAir", "feather") > low("inAir", "hammer") + 0.3);
    }
    assert.match(said({ shows: "fall" }), /the feather after 3\.6/);
  });

  void test("the skydiver's two arrows meet as the speed stops growing", () => {
    const at = (t: number): number =>
      long(shaft({ shows: "fall", step: 2, t }, "airPush")) * F.SKY_FORCE;
    const weight = F.BODY * L.G;
    near(
      long(shaft({ shows: "fall", step: 2, t: 3 }, "diverWeight")) *
        F.SKY_FORCE,
      weight,
      1,
    );
    near(at(3), weight * L.falling(F.MOST.person, 3).drag, 1);
    assert.ok(at(3) < at(6) && at(6) < at(15));
    close(at(15), weight, 0.03);
    assert.equal(of({ shows: "fall", step: 2, t: 0 }, "airPush").length, 0);
  });

  void test("one mass, three weights, by the arrows", () => {
    for (const w of ["earth", "moon", "jupiter"] as const) {
      const v = shaft({ shows: "weight" }, `${w}Weight`, "weighs");
      assert.ok(v[1] < 0);
      near(long(v) * F.WEIGHT_FORCE, 70 * F.WORLDS_PULL[w], 1, w);
    }
    assert.match(said({ shows: "weight" }), /mass: 70 kilograms/);
  });

  void test("the Station is as high as it says, by the Earth's own curve", () => {
    const b: Build = { shows: "weight", step: 1 };
    const ground = span(loops(b, "earthCurve"), 1)[1];
    const up = middle(loops(b, "station", "hull"))[1];
    near((up - ground) * F.HEIGHT_SCALE, F.STATION, 2);
    const there = long(shaft(b, "pullThere")) / long(shaft(b, "pullHere"));
    near(there, L.pullAt(F.STATION), 0.005);
    for (const height of [0, 420, 6371, 20_000]) {
      const at = middle(loops({ ...b, height }, "pullNow"));
      const on = F.onPulls(height, L.pullAt(height));
      near(at[0], on[0], 0.01);
      near(at[1], on[1], 0.01);
    }
  });

  void test("the cannonball is drawn on its path, and lands on the ground", () => {
    for (const speed of [2, 4, 5.9]) {
      const b: Build = { shows: "gravity", step: 2, speed };
      const at = middle(loops(b, "landing"));
      const c = F.onCannon([0, 0]);
      const r = Math.hypot(at[0] - c[0], at[1] - c[1]) * F.CANNON_SCALE;
      near(r, L.EARTH.radius, 15);
    }
    assert.match(said({ shows: "gravity", step: 2 }), /It is in orbit/);
    assert.match(
      said({ shows: "gravity", step: 2, speed: 10 }),
      /never comes back/,
    );
  });

  void test("friction gives only what it must, and then lets go", () => {
    for (const pull of [0, 20, 49]) {
      assert.equal(F.gripOn(pull), pull);
    }
    near(F.gripOn(50), 39.2, 0.1);
    for (const pull of [20, 60]) {
      const b: Build = { shows: "friction", step: 1, pull };
      near(long(shaft(b, "pulled")) * F.BLOCK_FORCE, pull, 0.2);
      near(long(shaft(b, "gripped")) * F.BLOCK_FORCE, F.gripOn(pull), 0.2);
    }
    for (const { key, grip } of F.ROADS) {
      const [a, z] = span(loops({ shows: "friction", step: 2 }, key), 0);
      near((z - a) / F.STOP_SCALE, L.stopsIn(F.CRASH.speed, grip), 0.3, key);
    }
  });

  void test("the box of a stop is always the same size", () => {
    const area = (stop: number): number => {
      const box = loops({ shows: "crash", stop }, "change");
      const [x, y] = [span(box, 0), span(box, 1)];
      return (x[1] - x[0]) * (y[1] - y[0]);
    };
    close(area(0.05), area(0.2), 1e-3);
    close(area(0.1), area(0.03), 1e-3);
    const b: Build = { shows: "crash", step: 1 };
    close(
      long(shaft(b, "withoutBelt", "stopForce")) /
        long(shaft(b, "withBelt", "stopForce")),
      12,
      0.01,
    );
  });

  void test("each picture is clean, at other times and amounts too", () => {
    const more: readonly Build[] = [
      ...[0, 1, 2, 5, 5.9, 9, 12].flatMap((t) => [
        { t },
        { step: 1, t },
        { shows: "push" as const, step: 1, t },
      ]),
      ...[0, 1, 2.5, 3].map((t) => ({ shows: "push" as const, t })),
      ...[0.5, 8].map((push) => ({ shows: "push" as const, push, t: 1 })),
      ...[0, 0.3, 1.1, 2, 4].map((t) => ({ shows: "fall" as const, t })),
      ...[0, 2, 5, 9, 15].flatMap((t) => [
        { shows: "fall" as const, step: 1, t },
        { shows: "fall" as const, step: 2, t },
      ]),
      ...[0, 30, 55, 80].map((t) => ({ shows: "weight" as const, step: 2, t })),
      ...[0, 3000, 12_000, 20_000].map((height) => ({
        shows: "weight" as const,
        step: 1,
        height,
      })),
      ...[1, 1.3, 3, 5, 8].map((far) => ({
        shows: "gravity" as const,
        step: 1,
        far,
      })),
      ...[0.5, 3, 5, 6, 7.5, 9, 12].map((speed) => ({
        shows: "gravity" as const,
        step: 2,
        speed,
      })),
      ...[0, 10, 48, 50, 80].map((pull) => ({
        shows: "friction" as const,
        step: 1,
        pull,
      })),
      ...[0.02, 0.05, 0.2].map((stop) => ({ shows: "crash" as const, stop })),
    ];
    for (const b of [...STEPS, ...more]) {
      assert.deepEqual(issues(draw(USE, b)), [], JSON.stringify(b));
    }
  });

  void test("words are large enough, and say what is a sketch or chosen", () => {
    const small: string[] = [];
    const look = (els: readonly Element[]): void => {
      for (const e of els) {
        if (e.kind === "group") {
          look(e.children);
        } else if (e.kind === "text" && (e.size ?? 1) < 0.24) {
          small.push(e.text);
        }
      }
    };
    for (const b of STEPS) {
      look(elsAt(b));
    }
    assert.deepEqual(small, []);
    assert.match(said({ shows: "friction" }), /A sketch/);
    assert.match(said({ shows: "crash", step: 1 }), /distances are chosen/);
    assert.match(said({ shows: "weight" }), /Jupiter has no ground/);
  });

  void test("a step that isn't there is turned away in words", () => {
    const errors = (b: Record<string, unknown>): string =>
      draw(USE, b)
        .issues.map((i) => i.message)
        .join("\n");
    assert.match(errors({ shows: "push", step: 2 }), /goes from 0 to 1/);
  });
});
