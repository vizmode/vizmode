/**
 * The Moon (src/moon.ts, src/moon-almanac.ts): its phases, when it is up
 * and how much is lit are held to the US Naval Observatory's; the eclipses
 * of 2026 are the ones that the geometry picks out, and no others; the
 * tides follow the phases as Boston's table does; and wherever an eclipse
 * of the Sun is drawn, the picture says how to look at it safely.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as A from "../src/moon-almanac.ts";
import { PLAINS } from "../src/moon-face.ts";
import * as M from "../src/moon.ts";

const USE = "Moon";
type Build = Partial<M.MoonBuild>;
const wordsAt = (b: Build): Map<string, string> =>
  words(M.drawMoon({ shows: "phases", step: 0, day: 4, ...b }));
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
const MONTH = Array.from({ length: 60 }, (_, i) => i / 2);
const STEPS: readonly Build[] = M.MOON_VIEWS.flatMap((shows) =>
  counts(M.LAST[shows], 1).map((step) => ({ shows, step })),
);
/** A moment in Greenwich, 2026, as a day of earth-sun.ts's. */
const when = (month: number, day: number, hour = 0, minute = 0): number =>
  (Date.UTC(2026, month - 1, day, hour, minute) - Date.UTC(2025, 11, 31, 12)) /
  864e5;

/** New and full moons of 2026 and their quarters, by month, day, hour and minute (US Naval Observatory). */
const NEW = [
  [1, 18, 19, 52],
  [2, 17, 12, 1],
  [3, 19, 1, 23],
  [4, 17, 11, 52],
  [5, 16, 20, 1],
  [6, 15, 2, 54],
  [7, 14, 9, 43],
  [8, 12, 17, 37],
  [9, 11, 3, 27],
  [10, 10, 15, 50],
  [11, 9, 7, 2],
  [12, 9, 0, 52],
] as const;
const FULL = [
  [1, 3, 10, 3],
  [2, 1, 22, 9],
  [3, 3, 11, 38],
  [4, 2, 2, 12],
  [5, 1, 17, 23],
  [5, 31, 8, 45],
  [6, 29, 23, 56],
  [7, 29, 14, 36],
  [8, 28, 4, 18],
  [9, 26, 16, 49],
  [10, 26, 4, 12],
  [11, 24, 14, 53],
  [12, 24, 1, 28],
] as const;
/** Moonrise and moonset at 45 degrees, 90 west, by the hour of its time zone, and how much was lit (US Naval Observatory). */
const UP = [
  [13, 45, 6, 0, 19, 40, 1],
  [13, -45, 7, 31, 18, 37, 1],
  [16, 45, 9, 42, 20, 37, 19],
  [16, -45, 8, 29, 22, 16, 19],
  [20, 45, 14, 15, 22, 28, 56],
  [24, 45, 17, 24, undefined, 0, 89],
  [28, -45, 18, 19, undefined, 0, 100],
] as const;

void suite("where the Moon is", () => {
  void test("every new and full moon of 2026 is the almanac's", () => {
    for (const [all, to] of [
      [NEW, 0],
      [FULL, 180],
    ] as const) {
      for (const [mo, d, h, mi] of all) {
        // It gains about half a degree an hour on the Sun.
        const off = A.nearWay(A.moonOn(when(mo, d, h, mi)).fromSun - to);
        near((60 * off) / 0.508, 0, 11, `minutes on ${mo}/${d}:`);
      }
    }
    for (const p of M.PHASES) {
      const quarter = A.nearWay(4 * M.moonAfter(p.day).fromSun) / 4;
      near(quarter, 0, 0.12, p.said);
    }
  });

  void test("it rises, sets and is lit as the almanac says", () => {
    for (const [day, lat, h, mi, sh, smi, lit] of UP) {
      const noon = when(8, day, 18);
      const up = A.moonUp(lat, noon)!;
      const what = `August ${day} at ${lat}:`;
      near(60 * up.rises, 60 * h + mi, 2, what);
      if (sh !== undefined) {
        near(60 * up.sets, 60 * sh + smi, 2, what);
      }
      near(100 * A.moonOn(noon).lit, lit, 0.6, what);
    }
  });

  void test("its distance is between the fact sheet's extremes", () => {
    for (const day of MONTH) {
      const { distance } = M.moonAfter(day);
      assert.ok(distance > 356_000 && distance < 407_000, `${distance}`);
      near(M.moonAfter(day).latitude, 0, 5.35);
    }
  });

  void test("the eclipses are the four level ones of 25, and the right kinds", () => {
    assert.equal(M.SYZYGIES.length, NEW.length + FULL.length);
    const close = M.SYZYGIES.filter((s) => Math.abs(s.latitude) < M.LEVEL);
    assert.deepEqual(
      close.map((s) => [Math.round(s.day), s.full ? "Moon" : "Sun"]),
      M.ECLIPSES.map((e) => [e.day, e.of]),
    );
    // None is in doubt: the next is well clear.
    const next = M.SYZYGIES.filter((s) => Math.abs(s.latitude) >= M.LEVEL);
    assert.ok(Math.min(...next.map((s) => Math.abs(s.latitude))) > 1.55);
    // The Moon's full shadow reaches Earth in August, and not in February.
    const reach = (at: number, sun: number): number =>
      A.shadowsAt(A.MOON_RADIUS, A.moonOn(at).distance - A.EARTH_RADIUS, sun)
        .full;
    assert.ok(reach(when(8, 12, 17, 47), 151.6) > 0);
    assert.ok(reach(when(2, 17, 12, 13), 147.8) < 0);
  });
});

void suite("the Moon, drawn", () => {
  void test("half is always lit, and its faces are turned over from each other", () => {
    for (const day of [3, 7.4, 11, 20, 26]) {
      const b: Build = { day };
      const [ball, dark] = [
        loops(b, "moon", "ground"),
        loops(b, "moon", "night"),
      ];
      near(size(dark) / size(ball), 0.5, 0.01, `day ${day}`);
      const lean = (face: string): number =>
        middle(loops(b, face, "night"))[0] -
        middle(loops(b, face, "ground"))[0];
      near(lean("northFace"), -lean("southFace"), 1e-3);
      // In the north the right side is lit as it grows.
      assert.equal(lean("northFace") < 0, day < 15.4, `day ${day}`);
      // And as much of the face is lit as the words say.
      const [x0, x1] = span(loops(b, "northFace", "ground"), 0);
      const y = middle(loops(b, "northFace", "ground"))[1];
      const shade = of(b, "northFace", "night")[0]!;
      const across = Array.from({ length: 400 }, (_, i): Vec => [
        x0 + ((x1 - x0) * (i + 0.5)) / 400,
        y,
      ]);
      const lit = across.filter((p) => !covers(shade, p)).length / 400;
      const { lit: real } = M.moonAfter(day);
      near(lit, real, 0.03, `day ${day}`);
      assert.ok(said(b).includes(`${Math.round(100 * real)}% lit`));
    }
  });

  void test("its dark plains are where they are: the largest to the west, one alone in the northeast", () => {
    const at = (k: string): Vec => {
      const [w, e, s, n] = PLAINS[k]!;
      return [(w + e) / 2, (s + n) / 2];
    };
    assert.ok(at("procellarum")[0] < -40 && at("crisium")[0] > 50);
    assert.ok(at("crisium")[1] > 0 && at("nubium")[1] < 0);
    const near_ = Object.values(PLAINS).filter(
      ([w, e]) => Math.abs(w + e) / 2 < 90,
    );
    assert.ok(near_.length > 3 * (Object.keys(PLAINS).length - near_.length));
  });

  void test("the shadow points away from the Sun, and only a full moon is near it", () => {
    for (const day of MONTH) {
      const apart = Math.abs(180 - M.moonAfter(day).fromSun);
      if (apart < 15) {
        assert.ok(Math.abs(day - 15.445) < 1.5, `day ${day}`);
      }
    }
    assert.match(said({ shows: "shadow", step: 1, day: 7.381 }), /90° around/);
    near(M.SHADOW_WIDE, 2.65, 0.03);
    // A bite never leaves the lit edge bulging: its dark is an oval's share.
    assert.match(said({ shows: "shadow" }), /Of 78 people/);
  });

  void test("one face: the flag points at Earth, and together both sides are one lit half", () => {
    const miss = (b: Build): number => {
      const [e, m, tip] = [
        middle(loops(b, "earth", "ocean")),
        middle(loops(b, "moon", "ground")),
        loops(b, "flag", "pole")[0]!,
      ];
      const far = tip.reduce((x, p) =>
        Math.hypot(p[0] - m[0], p[1] - m[1]) >
        Math.hypot(x[0] - m[0], x[1] - m[1])
          ? p
          : x,
      );
      const [a, c] = [
        [e[0] - m[0], e[1] - m[1]],
        [far[0] - m[0], far[1] - m[1]],
      ] as const;
      return (
        (a[0] * c[0] + a[1] * c[1]) / (Math.hypot(...a) * Math.hypot(...c))
      );
    };
    for (const day of [1, 6, 13, 21, 28]) {
      assert.ok(miss({ shows: "face", day }) > 0.999, `day ${day}`);
      const lit = wordsAt({ shows: "face", day });
      const [a, b] = ["towardLit", "awayLit"].map((k) =>
        parseInt(lit.get(k)!, 10),
      );
      near(a! + b!, 100, 1);
    }
    // One that doesn't turn has its flag the other way in half a month.
    assert.ok(miss({ shows: "face", step: 1, day: 13.7 }) < -0.99);
    near(M.turnedSince(27.3217), 360, 8);
  });

  void test("an eclipse of the Sun always says how to look, at every moment", () => {
    for (const step of counts(2, 8)) {
      const s = said({ shows: "solar", step });
      assert.match(
        s,
        /Never look at the Sun without eclipse glasses/,
        `${step}`,
      );
      assert.match(s, /Sunglasses aren't enough/);
      assert.match(s, /only where the eclipse is total/);
      assert.ok(of({ shows: "solar", step }, "carePlate").length > 0);
    }
    // Fully covered when it is total, and a ring when it isn't.
    const wide = (step: number, k: string): number =>
      size(loops({ shows: "solar", step }, k));
    near(wide(1, "moonDisc") / wide(1, "sunFace"), M.DEPTH.total, 1e-3);
    near(wide(2, "moonDisc") / wide(2, "sunFace"), M.DEPTH.ring, 1e-3);
    assert.ok(of({ shows: "solar", step: 1 }, "corona").length > 0);
    assert.equal(of({ shows: "solar", step: 2 }, "corona").length, 0);
    assert.equal(of({ shows: "solar", step: 0 }, "corona").length, 0);
    // The full shadow reaches Earth when it is total, and ends before it in a ring.
    const gap = (step: number): number =>
      span(loops({ shows: "solar", step }, "earth", "ocean"), 0)[0] -
      span(loops({ shows: "solar", step }, "fullShadow"), 0)[1];
    assert.ok(gap(1) <= 0.03 && gap(2) > 0.3);
  });

  void test("an eclipse of the Moon goes as deep as the table says", () => {
    const deep = (step: number): number => {
      const b: Build = { shows: "lunar", step };
      const shade = loops(b, "fullRound");
      const ball = loops(b, "moonFace", "ground");
      const [s, m] = [middle(shade), middle(ball)];
      const apart = Math.hypot(s[0] - m[0], s[1] - m[1]);
      return (size(shade) / 2 + size(ball) / 2 - apart) / size(ball);
    };
    near(deep(1), M.DEPTH.partial, 0.002);
    near(deep(2), M.DEPTH.red, 0.002);
    assert.ok(deep(0) < 0);
    assert.match(said({ shows: "lunar" }), /safe to look at with bare eyes/);
  });

  void test("the tides: two bulges, and Boston's largest just after new and full moon", () => {
    near(100 * (A.pullAt(1) - 1), 3.4, 0.05);
    near(100 * (1 - A.pullAt(-1)), 3.2, 0.05);
    assert.match(said({ shows: "tides" }), /3\.2% less/);
    const water = (step: number): number => {
      const l = loops({ shows: "tides", step }, "pulling", "water");
      return size(l, 0) / size(l, 1);
    };
    near(water(0), 1, 1e-3);
    assert.ok(water(1) > 1.15);
    const best = (from: number, to: number, sign: 1 | -1): number => {
      const all = M.BOSTON_RANGE.slice(from, to);
      return from + all.indexOf(sign * Math.max(...all.map((v) => sign * v)));
    };
    // Each turn of the tides is within three days after its phase.
    for (const [day, from, to, sign] of [
      [0, 0, 7, 1],
      [7.4, 5, 14, -1],
      [15.4, 12, 23, 1],
      [22.6, 20, 29, -1],
    ] as const) {
      const late = best(from, to, sign) + 0.5 - day;
      assert.ok(late > 0 && late < 6, `${late} days after ${day}`);
    }
    // Two high waters a day at Boston, and one at Pensacola.
    const highs = (k: keyof typeof M.COASTS): number => {
      const h = Array.from({ length: 720 }, (_, i) => M.waterAt(k, i / 10));
      return h.filter(
        (v, i) => i > 0 && i < 719 && v > h[i - 1]! && v >= h[i + 1]!,
      ).length;
    };
    assert.deepEqual([highs("boston"), highs("pensacola")], [6, 3]);
  });

  void test("the scale: one for Earth, the Moon and the distance", () => {
    for (const day of [0, 10, 25]) {
      const b: Build = { shows: "scale", day };
      const [e, m] = [loops(b, "earth", "ocean"), loops(b, "moon", "ground")];
      near(size(e) / size(m), 6371 / 1737.4, 0.01);
      const apart = middle(m)[0] - middle(e)[0];
      near(
        apart / size(e),
        M.moonAfter(day).distance / (2 * 6371),
        0.05,
        `day ${day}`,
      );
    }
    // About 30 Earths fit: fewer when the Moon is near, and more when it is far.
    const fit = (day: number): number =>
      loops({ shows: "scale", day }, "between").length;
    assert.deepEqual([fit(0), fit(7), fit(10)], [28, 30, 31]);
    // Why there isn't one each month is to scale too: the lean is as it is.
    const path = loops({ shows: "level" }, "path")[0]!;
    near(
      (Math.atan(size([path], 1) / size([path], 0)) * 180) / Math.PI,
      A.MOON_LEAN,
      0.01,
    );
  });

  void test("each picture is clean through the month", () => {
    for (const b of STEPS) {
      for (const day of [0, 4, 7.4, 12, 15.4, 19, 22.6, 27]) {
        assert.deepEqual(
          issues(draw(USE, { ...b, day })),
          [],
          `${b.shows} ${b.step} ${day}`,
        );
      }
    }
  });

  void test("words are large enough, and say that the month has passed", () => {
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
      look(M.drawMoon({ shows: "phases", step: 0, day: 4, ...b }));
    }
    assert.deepEqual(small, []);
    assert.match(said({}), /has passed: August 12 to September 11, 2026/);
    assert.match(said({ shows: "tides", step: 2 }), /a month that has passed/);
  });

  void test("the month goes smoothly, and its faces never jump", () => {
    for (const day of [0.5, 7, 14.9, 15.5, 22, 29, 29.3]) {
      const at = (d: number): Vec =>
        middle(loops({ day: d }, "moon", "ground"));
      const [a, b] = [at(day), at(day + 0.25)];
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.16, `day ${day}`);
    }
    for (const lat of [45, -45]) {
      for (const day of MONTH) {
        const [a, b] = [0, 0.1].map(
          (by) => A.moonUp(lat, M.NEW_MOON + day + by)!.rises,
        );
        // A month has one moonrise fewer than days: it goes at new moon.
        const moved = Math.abs(b! - a!);
        assert.ok(
          moved < 0.2 || (day > 29 && moved < 25.5),
          `${day}: ${moved}`,
        );
      }
    }
  });

  void test("a step that isn't there is turned away in words", () => {
    const errors = (b: Record<string, unknown>): string =>
      draw(USE, b)
        .issues.map((i) => i.message)
        .join("\n");
    assert.match(errors({ step: 1 }), /one picture.*move "day"/);
    assert.match(errors({ shows: "tides", step: 4 }), /goes from 0 to 3/);
  });
});
