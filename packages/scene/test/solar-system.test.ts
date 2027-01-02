/**
 * The solar system (src/solar-system.ts, src/solar-almanac.ts,
 * src/worlds.ts): the planets are where JPL's full ephemeris has them;
 * sizes, distances and the street are each to one scale; Mars turns in
 * the sky when the numbers say, in both pictures at once; all eight are
 * on Kepler's line; and each planet's marks and rings are where they are.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { PLANET_KINDS } from "../src/planet.ts";
import * as A from "../src/solar-almanac.ts";
import * as S from "../src/solar-system.ts";
import { WORLDS } from "../src/worlds.ts";

const USE = "SolarSystem";
type Build = Partial<S.SolarBuild>;
const elsAt = (b: Build): Element[] =>
  S.drawSolar({ shows: "sizes", step: 0, day: 0, planet: "jupiter", ...b });
const wordsAt = (b: Build): Map<string, string> => words(elsAt(b));
const said = (b: Build): string => [...wordsAt(b).values()].join("\n");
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
const size = (ls: readonly (readonly Vec[])[], d: 0 | 1 = 0): number =>
  span(ls, d)[1] - span(ls, d)[0];
const middle = (ls: readonly (readonly Vec[])[]): Vec => {
  const [x, y] = [span(ls, 0), span(ls, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by: number, what = ""): void =>
  assert.ok(Math.abs(a - b) <= by, `${what} ${a}, not ${b}`);
const STEPS: readonly Build[] = [
  ...S.SOLAR_VIEWS.flatMap((shows) =>
    counts(S.LAST[shows], 1).map((step) => ({ shows, step })),
  ),
  ...(Object.keys(WORLDS) as (keyof typeof WORLDS)[]).map((planet) => ({
    shows: "planet" as const,
    planet,
  })),
];

/** JPL Horizons: each planet from the Sun, in astronomical units in the plane of Earth's orbit, by Julian date. */
const HORIZONS: Readonly<
  Record<A.PlanetName, readonly (readonly [number, number, number, number])[]>
> = {
  mercury: [
    [2451545.0, -0.13009, -0.44729, -0.0246],
    [2455197.5, 0.05091, 0.30267, 0.02006],
    [2460676.5, -0.3873, -0.16172, 0.02231],
    [2461042.5, -0.19566, -0.42033, -0.0164],
    [2461192.5, -0.32065, 0.14711, 0.04143],
    [2461407.5, 0.0907, -0.44495, -0.04468],
    [2461772.5, 0.32387, -0.23671, -0.04905],
    [2465424.5, -0.39465, -0.10227, 0.02783],
  ],
  venus: [
    [2451545.0, -0.7183, -0.03265, 0.04101],
    [2455197.5, 0.05335, -0.72517, -0.01301],
    [2460676.5, 0.45342, 0.56222, -0.01844],
    [2461042.5, 0.10878, -0.71908, -0.01616],
    [2461192.5, -0.6695, 0.25865, 0.04218],
    [2461407.5, -0.57381, 0.43075, 0.03903],
    [2461772.5, 0.71927, 0.09042, -0.04026],
    [2465424.5, -0.10372, 0.71155, 0.01578],
  ],
  earth: [
    [2451545.0, -0.17714, 0.96724, -0.0],
    [2455197.5, -0.17602, 0.96742, -2e-5],
    [2460676.5, -0.17868, 0.96698, -5e-5],
    [2461042.5, -0.19146, 0.96449, -6e-5],
    [2461192.5, -0.3439, -0.95378, 6e-5],
    [2461407.5, -0.18703, 0.96539, -6e-5],
    [2461772.5, -0.18268, 0.96622, -6e-5],
    [2465424.5, -0.1729, 0.96805, -8e-5],
  ],
  mars: [
    [2451545.0, 1.39072, -0.01342, -0.03447],
    [2455197.5, -0.72967, 1.45429, 0.04839],
    [2460676.5, -0.52169, 1.52523, 0.04476],
    [2461042.5, 0.35468, -1.38239, -0.03767],
    [2461192.5, 1.3438, 0.4324, -0.02389],
    [2461407.5, -1.03477, 1.28066, 0.05221],
    [2461772.5, 0.90673, -1.05634, -0.04437],
    [2465424.5, 0.28585, 1.51628, 0.02478],
  ],
  jupiter: [
    [2451545.0, 4.00118, 2.93858, -0.10179],
    [2455197.5, 4.50906, -2.16648, -0.09191],
    [2460676.5, 1.05603, 4.97145, -0.04428],
    [2461042.5, -1.70123, 4.92678, 0.0176],
    [2461192.5, -2.73748, 4.49813, 0.04256],
    [2461407.5, -3.99645, 3.53505, 0.07473],
    [2461772.5, -5.27872, 1.23801, 0.11296],
    [2465424.5, -2.0497, 4.80957, 0.02587],
  ],
  saturn: [
    [2451545.0, 6.40641, 6.56999, -0.36908],
    [2455197.5, -9.46426, 0.25868, 0.37221],
    [2460676.5, 9.46107, -1.76461, -0.34588],
    [2461042.5, 9.50688, 0.2633, -0.38301],
    [2461192.5, 9.40017, 1.09578, -0.39327],
    [2461407.5, 9.11906, 2.27203, -0.40256],
    [2461772.5, 8.30181, 4.17216, -0.40313],
    [2465424.5, -8.76561, 3.16011, 0.29409],
  ],
  uranus: [
    [2451545.0, 14.43186, -13.73432, -0.23814],
    [2455197.5, 20.03662, -1.53273, -0.26523],
    [2460676.5, 11.10363, 16.09448, -0.0842],
    [2461042.5, 9.87688, 16.80182, -0.06567],
    [2461192.5, 9.35852, 17.06555, -0.05797],
    [2461407.5, 8.60106, 17.41624, -0.04684],
    [2461772.5, 7.27978, 17.93598, -0.02777],
    [2465424.5, -6.84804, 17.40612, 0.15328],
  ],
  neptune: [
    [2451545.0, 16.81205, -24.99176, 0.12722],
    [2455197.5, 24.81715, -16.89758, -0.22394],
    [2460676.5, 29.87993, -0.63419, -0.6755],
    [2461042.5, 29.87204, 0.5221, -0.69913],
    [2461192.5, 29.85602, 0.99547, -0.70852],
    [2461407.5, 29.82023, 1.67317, -0.72166],
    [2461772.5, 29.72513, 2.82088, -0.74314],
    [2465424.5, 26.4132, 13.81649, -0.89311],
  ],
};
const dayOf = (jd: number): number => jd - 2_461_406.5;
const short = (deg: number): number => Math.abs(((deg + 540) % 360) - 180);

void suite("where the planets are", () => {
  void test("each is where JPL's full ephemeris has it, within a fifth of a degree", () => {
    for (const name of A.PLANET_NAMES) {
      for (const [jd, x, y, z] of HORIZONS[name]) {
        const p = A.planetOn(name, dayOf(jd));
        const what = `${name} on ${jd}:`;
        near(short(A.wayTo(p) - A.wayTo([x, y])), 0, 0.2, what);
        const off = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
        near(off / Math.hypot(x, y, z), 0, 0.004, what);
      }
    }
  });

  void test("days are dates", () => {
    assert.equal(S.dated(0), "January 1, 2027");
    assert.equal(S.dated(364), "December 31, 2027");
    assert.equal(S.dated(365 + 59), "February 29, 2028");
    assert.equal(S.dated(A.FIRST_DAY), "January 1, 1800");
    assert.equal(S.dated(S.TIGHTEST.day), "June 9, 1817");
    assert.equal(A.dateOf(A.LAST_DAY).y, 2049);
  });

  void test("the eight never fit a slice under 83 degrees in the 250 years", () => {
    let best = [360, 0];
    for (let day = A.FIRST_DAY; day <= A.LAST_DAY; day += 1) {
      const { wide } = A.slice(day);
      if (wide < best[0]!) {
        best = [wide, day];
      }
    }
    near(best[0]!, S.TIGHTEST.wide, 0.01);
    assert.equal(best[1], S.TIGHTEST.day);
    // And the slice does hold them all.
    for (const day of [0, S.TIGHTEST.day, 4000]) {
      const { from, wide } = A.slice(day);
      for (const n of A.PLANET_NAMES) {
        const into = (A.wayTo(A.planetOn(n, day)) - from + 720) % 360;
        assert.ok(into < wide + 1e-6 || into > 360 - 1e-6, `${n} ${day}`);
      }
    }
  });
});

void suite("the solar system, drawn", () => {
  void test("sizes are to one scale, and so are distances", () => {
    const b: Build = { shows: "sizes" };
    const wide = (n: string): number => size(loops(b, n, "world", "ground"));
    for (const n of A.PLANET_NAMES) {
      near(
        wide(n) / wide("earth"),
        S.FACTS[n].wide / S.FACTS.earth.wide,
        0.03 * (S.FACTS[n].wide / S.FACTS.earth.wide),
        n,
      );
    }
    near(S.SUN_WIDE / S.FACTS.earth.wide, 109, 0.5);
    // All the others would fit in Jupiter, by room.
    const room = (n: A.PlanetName): number => {
      const w = S.FACTS[n].wide / 1e5;
      return w * w * w * (1 - WORLDS[n].flat);
    };
    const others = A.PLANET_NAMES.filter((n) => n !== "jupiter");
    assert.ok(others.reduce((sum, n) => sum + room(n), 0) < room("jupiter"));
    for (const n of A.PLANET_NAMES) {
      const at = middle(loops({ step: 1 }, n, "world", "ground"))[0];
      near(at, S.along(S.auOf(n)), 0.02, n);
    }
  });

  void test("the street: the same scale for a ball, a seed and nine blocks", () => {
    const { far, wide } = S.inStreet("earth");
    near(far, 23.7, 0.1);
    near(wide, 2, 0.05);
    near(S.inStreet("neptune").far / S.BLOCK, 8.9, 0.1);
    near(S.inStreet("neptune").wide, 7.8, 0.1);
    // For Earth to be a millimeter wide, Neptune is 350 meters off.
    near((S.FACTS.neptune.far * 1e6) / S.FACTS.earth.wide / 1000, 354, 1);
    assert.match(said({ step: 2 }), /24 meters away/);
    assert.match(said({ step: 2 }), /another ball, 6,400 kilometers away/);
  });

  void test("the orbits: each planet is on its own, where the day has it", () => {
    for (const [step, names] of [
      [0, A.PLANET_NAMES.slice(0, 4)],
      [1, A.PLANET_NAMES.slice(4)],
    ] as const) {
      for (const day of [0, 300]) {
        const b: Build = { shows: "orbits", step, day };
        const sun = middle(loops(b, "sun", "rim"));
        const at = names.map((n): Vec => {
          const p = middle(loops(b, `${n}Here`, "ground"));
          return [p[0] - sun[0], p[1] - sun[1]];
        });
        const scale = names.map((n, i) => {
          const [x, y] = A.planetOn(n, day);
          near(short(A.wayTo(at[i]!) - A.wayTo([x, y])), 0, 0.6, n);
          return Math.hypot(...at[i]!) / Math.hypot(x, y);
        });
        near(Math.max(...scale) / Math.min(...scale), 1, 0.01);
      }
    }
  });

  void test("falling: 30 kilometers along and 3 millimeters down, and the slower the farther", () => {
    near(S.fallOf("earth"), 3, 0.05);
    near(S.fallOf("jupiter"), 0.1, 0.02);
    near(S.fallOf("neptune"), 0.003, 0.0005);
    const speeds = A.PLANET_NAMES.map((n) => S.FACTS[n].speed);
    assert.deepEqual(
      speeds,
      speeds.toSorted((a, b) => b - a),
    );
  });

  void test("Kepler's line: all eight, and a comet and Pluto, by numbers and as drawn", () => {
    for (const n of A.PLANET_NAMES) {
      const [a, year] = S.pathOf(n);
      near((year * year) / (a * a * a), 1, 0.004, n);
      // And the fact sheet's years are those years.
      near(S.FACTS[n].year / 365.25 / year, 1, 0.008, n);
    }
    const at = A.PLANET_NAMES.map((n) =>
      middle(loops({ shows: "falling", step: 2 }, "rule", n, "ground")),
    );
    const [first, last] = [at[0]!, at.at(-1)!];
    const slope = (last[1] - first[1]) / (last[0] - first[0]);
    for (const [x, y] of at) {
      near(y, first[1] + slope * (x - first[0]), 0.02);
    }
    near(Math.round(9.54 * 9.54 * 9.54), 868, 0);
    near(Math.round(29.45 * 29.45), 867, 0);
  });

  void test("backward: Mars turns on the days said, in the sky and not in space", () => {
    const moves = (day: number): number =>
      ((A.fromEarth("mars", day + 1).along -
        A.fromEarth("mars", day).along +
        540) %
        360) -
      180;
    for (let day = -90; day < 130; day++) {
      const back = day >= S.TURNS[0] && day < S.TURNS[1];
      assert.equal(moves(day) < 0, back, `day ${day}`);
      // In space both only ever go forward.
      for (const n of ["earth", "mars"] as const) {
        const step =
          (A.wayTo(A.planetOn(n, day + 1)) -
            A.wayTo(A.planetOn(n, day)) +
            360) %
          360;
        assert.ok(step > 0.3 && step < 1.2, `${n} ${day}`);
      }
    }
    assert.equal(S.dated(S.TURNS[0]), "January 11, 2027");
    assert.equal(S.dated(S.TURNS[1]), "April 2, 2027");
    for (const day of [-40, 50, 110]) {
      const way = moves(day) < 0 ? /going backward/ : /going forward/;
      assert.match(said({ shows: "backward", day }), way);
      // The line of sight runs from Earth through Mars.
      const b: Build = { shows: "backward", day };
      const [e, m] = ["earth", "mars"].map((n) =>
        middle(loops(b, "fromAbove", n, "ground")),
      ) as [Vec, Vec];
      const f = A.fromEarth("mars", day);
      near(short(A.wayTo([m[0] - e[0], m[1] - e[1]]) - f.along), 0, 1);
      // The wheel on a wheel points the same way.
      const w: Build = { shows: "backward", step: 1, day };
      const [c, p] = ["earth", "mars"].map((n) =>
        middle(loops(w, "wheels", n, "ground")),
      ) as [Vec, Vec];
      near(short(A.wayTo([p[0] - c[0], p[1] - c[1]]) - f.along), 0, 1);
    }
  });

  void test("the belt is as empty as it says, and the edges are in order", () => {
    near(S.BELT_APART, 3.6, 0.1);
    assert.match(said({ shows: "rest" }), /some 4 million kilometers/);
    assert.match(said({ shows: "rest" }), /9 times as far/);
    const out = S.EDGES.map((e) => e.au);
    assert.deepEqual(
      out,
      out.toSorted((a, b) => a - b),
    );
    assert.match(
      said({ shows: "rest", step: 2 }),
      /173 times .* January 2, 2027/,
    );
    // Light takes a day to go as far as Voyager 1, near enough.
    near((S.VOYAGER * 499.005) / 86_400, 1, 0.01);
  });

  void test("the comet's tail points away from the Sun, and only near it", () => {
    const at = (day: number): { tail: number; away: number } => {
      const b: Build = { shows: "rest", step: 1, day };
      const tail = loops(b, "cometView", "tail");
      if (tail.length === 0) {
        return { tail: 0, away: 1 };
      }
      const [sun, comet, far] = [
        middle(loops(b, "cometView", "sun", "rim")),
        middle(loops(b, "comet")),
        middle(tail),
      ];
      const [u, v] = [
        [comet[0] - sun[0], comet[1] - sun[1]],
        [far[0] - comet[0], far[1] - comet[1]],
      ] as const;
      return {
        tail: size(tail) + size(tail, 1),
        away:
          (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)),
      };
    };
    for (const day of [-15_050, -14_860, -14_700]) {
      assert.ok(at(day).tail > 0.3 && at(day).away > 0.98, `day ${day}`);
    }
    assert.equal(at(0).tail, 0);
    // Nearest in February 1986, and next in 2061.
    const near1986 = Math.hypot(...S.bodyOn("halley", -14_937));
    near(near1986, 0.57, 0.02);
    assert.equal(A.dateOf(-14_937 + 27_700).y, 2061);
  });

  void test("each planet's marks are where they are", () => {
    const b = (planet: S.SolarBuild["planet"]): Build => ({
      shows: "planet",
      planet,
    });
    // Saturn's rings: their radii beside the ball's, and the gap between.
    const across = (k: string): number => size(loops(b("saturn"), k));
    const ball = size(loops(b("saturn"), "world", "ground"));
    assert.ok(across("ringABehind") > across("ringBBehind"));
    const ring = (k: string) => WORLDS.saturn.rings.find((r) => r.key === k)!;
    near(ring("ringA").from - ring("ringB").to, 0.08, 0.001);
    assert.ok(across("ringOuterBehind") / ball > 1.9);
    // Jupiter's spot is south of the middle, and no wider than an eighth.
    const spot = loops(b("jupiter"), "redSpot");
    const whole = loops(b("jupiter"), "world", "ground");
    assert.ok(middle(spot)[1] < middle(whole)[1] - 0.17 * size(whole, 1));
    near(size(spot) / size(whole), 0.11, 0.02);
    near(size(whole, 1) / size(whole), 1 - WORLDS.jupiter.flat, 0.01);
    for (const [planet, part] of [
      ["pluto", "heart"],
      ["mars", "canyon"],
      ["neptune", "clouds"],
      ["saturn", "hexagon"],
    ] as const) {
      assert.ok(loops(b(planet), part).length > 0, planet);
    }
    for (const kind of Object.keys(WORLDS)) {
      assert.ok(PLANET_KINDS.includes(kind), kind);
    }
  });

  void test("each picture is clean, on other dates too", () => {
    for (const b of STEPS) {
      for (const day of b.shows === "orbits" || b.shows === "backward"
        ? [0, -76_542, 50, 700, 4000, 8000]
        : [0]) {
        assert.deepEqual(
          issues(draw(USE, { ...b, day })),
          [],
          `${b.shows} ${b.step} ${b.planet} ${day}`,
        );
      }
    }
  });

  void test("words are large enough, and dates are said to be worked out", () => {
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
    assert.match(said({ shows: "orbits" }), /Worked out/);
    assert.match(said({ shows: "backward" }), /Worked out/);
    assert.match(said({ shows: "orbits" }), /far too big/);
    assert.match(said({ step: 1 }), /far too big/);
  });

  void test("a step that isn't there is turned away in words", () => {
    const errors = (b: Record<string, unknown>): string =>
      draw(USE, b)
        .issues.map((i) => i.message)
        .join("\n");
    assert.match(errors({ shows: "planet", step: 1 }), /change "planet"/);
    assert.match(errors({ shows: "pluto", step: 2 }), /goes from 0 to 1/);
  });
});
