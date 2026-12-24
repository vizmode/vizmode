/**
 * How insulin and glucagon keep blood sugar steady
 * (blood-sugar-balance.ts): the sugar is counted and none is lost, each
 * hormone follows from the level alone and after it, each has a shape of
 * its own that goes to the organs that answer it, the liver fills and
 * empties, and the muscle only fills.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  inside,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import * as B from "../src/blood-sugar-balance.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "BloodSugarBalance";
const WHOLE = [0, 1, 2, 3, 4, 5];
/** The marks at a count whose keys hold every one of these. */
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const middle = (o: readonly Vec[]): Vec => [
  (span([o], 0)[0] + span([o], 0)[1]) / 2,
  (span([o], 1)[0] + span([o], 1)[1]) / 2,
];
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const STORES = [
  "mealSugar",
  "bloodSugar",
  "liverStore",
  "muscleStore",
] as const;
/** How many dots a part holds. */
const many = (course: number, part: (typeof STORES)[number]): number =>
  loops(course, part, "dots").length;
/** How high a hormone's column stands, of all it could. */
const column = (course: number, hormone: string): number => {
  const [fill, whole] = ["fill", "column"].map((k) =>
    span(loops(course, `${hormone}Level`, k), 1),
  ) as [[number, number], [number, number]];
  return (fill[1] - fill[0]) / (whole[1] - whole[0]);
};
const written = (course: number): string =>
  [...words(B.drawBloodSugar({ course })).values()].join(" ");
const near = (a: number, b: number, by: number, why: string): void => {
  assert.ok(Math.abs(a - b) <= by, `${why}: ${a}, not ${b}`);
};

void suite("how blood sugar is kept steady", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(B.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, B.LAST), []);
  });

  void test("each organ's name is under it, and each hormone's under its column", () => {
    for (const course of WHOLE) {
      for (const [label, part] of [
        ["pancreasSaid", "pancreas"],
        ["gutSaid", "gut"],
        ["liverSaid", "liver"],
        ["muscleSaid", "muscle"],
        ["brainSaid", "brain"],
      ] as const) {
        const [said, organ] = [loops(course, label), loops(course, part)];
        const [x, y] = [
          span(said, 0),
          [span(said, 1)[1], span(organ, 1)[0]] as const,
        ];
        near((x[0] + x[1]) / 2, middle(organ.flat())[0], 0.45, label);
        assert.ok(y[1] > y[0] && y[1] - y[0] < 0.5, `${course}: ${label}`);
        const [left, right] = span(organ, 0);
        assert.ok(x[0] > left - 0.1 && x[1] < right + 0.1, `${label} is wide`);
      }
      for (const hormone of ["insulin", "glucagon"]) {
        near(
          middle(loops(course, `${hormone}Level`, "said").flat())[0],
          middle(loops(course, `${hormone}Level`, "column").flat())[0],
          0.05,
          hormone,
        );
      }
    }
  });

  void test("the sugar in the blood is the level on the chart, and no dot is made or lost", () => {
    for (const course of WHOLE) {
      assert.equal(
        many(course, "bloodSugar") * B.PER_DOT,
        B.levelAt(course),
        `${course}`,
      );
    }
    for (const course of counts(B.LAST, 16)) {
      // Between counts a dot or two is ahead of the line, or behind it.
      near(
        many(course, "bloodSugar") * B.PER_DOT,
        B.levelAt(course),
        2.5 * B.PER_DOT,
        `the blood at ${course}`,
      );
    }
    const all = (count: number): number =>
      (["meal", "gut", "blood", "liver", "muscle", "used"] as const).reduce(
        (sum, place) => sum + B.heldAt(count, place),
        0,
      );
    for (const course of WHOLE) {
      assert.equal(all(course), all(0));
      for (const [part, place] of [
        ["mealSugar", "gut"],
        ["bloodSugar", "blood"],
        ["liverStore", "liver"],
        ["muscleStore", "muscle"],
      ] as const) {
        assert.equal(many(course, part), B.heldAt(course, place), part);
      }
    }
  });

  void test("the level rises after a meal, comes back, sags a little hours later and comes back, always in the usual range", () => {
    const level = WHOLE.map(B.levelAt);
    assert.deepEqual(level, [90, 130, 110, 90, 80, 90]);
    for (const course of counts(B.LAST, 16)) {
      const at = B.levelAt(course);
      assert.ok(at > B.USUAL[0] && at < B.USUAL[1], `${course}: ${at}`);
      // The mark is in the band, and at the end of the line.
      const [low, high] = span(loops(course, "usualRange", "band"), 1);
      const now = middle(loops(course, "level", "now").flat());
      near(
        (now[1] - low) / (high - low),
        (at - B.USUAL[0]) / (B.USUAL[1] - B.USUAL[0]),
        0.01,
        `the mark at ${course}`,
      );
    }
    // The two units say the same.
    for (const [mg, mmol] of [
      [70, 3.9],
      [140, 7.8],
    ] as const) {
      assert.match(written(0), new RegExp(`${mg} mg/dL ${mmol} mmol/L`));
      near(mg / 18.016, mmol, 0.05, `${mg} mg/dL`);
    }
  });

  void test("each hormone is worked out from the level alone, neither is ever gone, and they go opposite ways", () => {
    for (const course of WHOLE) {
      const level = B.levelAt(course);
      near(column(course, "insulin"), B.insulinFor(level), 0.01, "insulin");
      near(column(course, "glucagon"), B.glucagonFor(level), 0.01, "glucagon");
    }
    for (const course of counts(B.LAST, 8)) {
      for (const hormone of ["insulin", "glucagon"] as const) {
        assert.ok(column(course, hormone) > 0.1, `${course}: no ${hormone}`);
        assert.ok(B.messengersAt(course, hormone).length > 0);
      }
    }
    for (let level = 71; level < 140; level++) {
      assert.ok(B.insulinFor(level) >= B.insulinFor(level - 1));
      assert.ok(B.glucagonFor(level) <= B.glucagonFor(level - 1));
    }
    // Between meals glucagon leads, and after one insulin does.
    for (const course of WHOLE) {
      assert.equal(
        column(course, "insulin") > column(course, "glucagon"),
        course === 1 || course === 2,
        `${course}`,
      );
    }
    // The end of it is the start of it.
    for (const hormone of ["insulin", "glucagon"]) {
      near(column(5, hormone), column(0, hormone), 1e-6, hormone);
      near(column(3, hormone), column(0, hormone), 1e-6, hormone);
    }
  });

  void test("the level moves first, and the hormones answer once it has moved", () => {
    const moves = (f: (c: number) => number, a: number, b: number): boolean =>
      Math.abs(f(a) - f(b)) > 1e-6;
    const insulin = (c: number): number => column(c, "insulin");
    const glucagon = (c: number): number => column(c, "glucagon");
    for (const from of [0, 2, 3, 4]) {
      let [level, hormone]: [number[], number[]] = [[], []];
      for (const step of counts(1, 32).slice(1)) {
        const [a, b] = [from + step - 1 / 32, from + step];
        if (moves(B.levelAt, a, b)) {
          level = [...level, step];
        }
        if (moves(insulin, a, b) || moves(glucagon, a, b)) {
          hormone = [...hormone, step];
        }
      }
      assert.ok(level.length > 4 && hormone.length > 4, `${from} is still`);
      // One step of the 32 may hold the end of one and the start of the other.
      assert.ok(Math.max(...level) <= Math.min(...hormone), `${from}`);
    }
    // While insulin works, it stays high.
    for (const step of counts(1, 8)) {
      assert.ok(insulin(1 + step) > 0.95 && glucagon(1 + step) < 0.15);
    }
  });

  void test("insulin has four sides and glucagon three, in the blood, on the columns and where they land", () => {
    const sides = (l: readonly Vec[]): number => {
      const on = l.filter((p, i) => apart(p, l.at(i - 1)!) > 1e-4);
      return on.filter((p, i) => {
        const [a, b] = [on.at(i - 1)!, on[(i + 1) % on.length]!];
        const [u, v] = [
          [p[0] - a[0], p[1] - a[1]],
          [b[0] - p[0], b[1] - p[1]],
        ] as const;
        const [cross, dot] = [
          u[0] * v[1] - u[1] * v[0],
          u[0] * v[0] + u[1] * v[1],
        ];
        return Math.abs(Math.atan2(cross, dot)) > 0.4;
      }).length;
    };
    for (const [hormone, n] of [
      ["insulin", 4],
      ["glucagon", 3],
    ] as const) {
      for (const course of WHOLE) {
        for (const l of [
          ...loops(course, `${hormone}InBlood`, "marks"),
          ...loops(course, `${hormone}Level`, "mark"),
          ...loops(course, `${hormone}Docks`, "cups"),
          ...loops(course, "pancreas", `${hormone}Cells`),
        ]) {
          assert.equal(sides(l), n, `${course}: ${hormone}`);
        }
      }
    }
  });

  void test("each hormone comes from the pancreas and lands where it is answered: insulin on the liver and the muscle, glucagon on the liver alone", () => {
    const over = (x: number, part: string): boolean => {
      const [left, right] = span(loops(0, part, "body"), 0);
      return x > left && x < right;
    };
    const landed = (course: number, hormone: "insulin" | "glucagon") =>
      B.messengersAt(course, hormone)
        .filter((m) => m.landed)
        .map((m) => (over(m.at[0], "liver") ? "liver" : "muscle"));
    const where = (course: number, hormone: "insulin" | "glucagon") => {
      const l = landed(course, hormone);
      return [
        l.filter((p) => p === "liver").length,
        l.filter((p) => p === "muscle").length,
      ];
    };
    assert.deepEqual(
      WHOLE.map((c) => where(c, "insulin")),
      [
        [0, 0],
        [0, 0],
        [3, 3],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4, 4.4, 5].map((c) => where(c, "glucagon")),
      [
        [1, 0],
        [0, 0],
        [0, 0],
        [1, 0],
        [1, 0],
        [3, 0],
        [1, 0],
      ],
    );
    // A seat is an outline, whatever is let out, and only a hormone fills it.
    for (const course of WHOLE) {
      const seats = [
        ...of(course, "insulinDocks"),
        ...of(course, "glucagonDocks"),
      ];
      assert.ok(seats.length > 0 && seats.every((m) => m.fill === null));
      for (const hormone of ["insulin", "glucagon"] as const) {
        const places = loops(course, `${hormone}Docks`, "cups").map(middle);
        const on = loops(course, `${hormone}InBlood`, "marks").map(middle);
        assert.equal(
          places.filter((p) => on.some((q) => apart(p, q) < 0.03)).length,
          landed(course, hormone).length,
          `${course}: ${hormone}`,
        );
      }
    }
    assert.equal(loops(0, "muscle", "glucagonDocks").length, 0);
    assert.equal(loops(0, "brain", "cups").length, 0);
    // One just let out is at the pancreas, under the vessel.
    const [left, right] = span(loops(0, "pancreas", "body"), 0);
    for (const [hormone, from] of [
      ["insulin", 0],
      ["glucagon", 3],
    ] as const) {
      const rest = B.messengersAt(from, hormone).map((m) => m.at.join(" "));
      let seen = 0;
      for (const step of counts(1, 128)) {
        for (const m of B.messengersAt(from + step, hormone)) {
          if (!rest.includes(m.at.join(" ")) && m.at[1] < -0.85) {
            assert.ok(m.at[0] > left && m.at[0] < right);
            seen++;
          }
        }
      }
      assert.ok(seen > 0, `no ${hormone} leaves the pancreas`);
    }
    // As many as the level calls for, each whole.
    assert.deepEqual(
      WHOLE.map((c) => [
        B.messengersAt(c, "insulin").length,
        B.messengersAt(c, "glucagon").length,
      ]),
      [
        [2, 2],
        [8, 1],
        [8, 1],
        [2, 2],
        [1, 6],
        [2, 2],
      ],
    );
    for (const course of WHOLE) {
      for (const hormone of ["insulin", "glucagon"] as const) {
        assert.ok(B.messengersAt(course, hormone).every((m) => m.size === 1));
      }
    }
    // Every one is in the vessel at each count.
    for (const course of WHOLE) {
      const vessel = loops(course, "vessel");
      for (const hormone of ["insulin", "glucagon"] as const) {
        for (const m of B.messengersAt(course, hormone)) {
          assert.ok(vessel.some((l) => insideOf(l, m.at)));
        }
      }
    }
  });

  void test("the stores wait for the hormone: no sugar goes in at 2 or more comes out at 5 until it has landed", () => {
    for (const [from, hormone, n] of [
      [1, "insulin", 6],
      [4, "glucagon", 3],
    ] as const) {
      for (const step of counts(1, 32)) {
        const c = from + step;
        if (B.sugarAt(c).some((d) => d.going)) {
          const on = B.messengersAt(c, hormone).filter((m) => m.landed).length;
          assert.ok(on >= n || step > 0.65, `${c}: ${on} landed`);
        }
      }
    }
  });

  void test("the liver fills and empties, the muscle only fills, and the brain always takes sugar", () => {
    const held = (place: "liver" | "muscle" | "used" | "gut"): number[] =>
      WHOLE.map((c) => B.heldAt(c, place));
    assert.deepEqual(held("liver"), [8, 8, 16, 21, 19, 13]);
    assert.deepEqual(held("muscle"), [7, 7, 10, 13, 13, 13]);
    assert.deepEqual(held("gut"), [0, 14, 6, 0, 0, 0]);
    for (const [i, n] of held("used").entries()) {
      assert.ok(i === 0 || n > held("used")[i - 1]!, `${i}: the brain waits`);
    }
    const arrows = (key: string): number[] =>
      WHOLE.filter((c) => of(c, key, "heads").length > 0);
    assert.deepEqual(arrows("fromGut"), [1, 2, 3]);
    assert.deepEqual(arrows("intoLiver"), [2, 3]);
    assert.deepEqual(arrows("intoMuscle"), [2, 3]);
    assert.deepEqual(arrows("outOfLiver"), [0, 4, 5]);
    assert.deepEqual(arrows("intoBrain"), WHOLE);
    assert.match(written(3), /liver: stores sugar/);
    assert.match(written(5), /liver: lets sugar out muscle: keeps its own/);
  });

  void test("it says the feedback where it happens, and nothing of treatment or diabetes", () => {
    assert.match(written(1), /level rises, so the pancreas lets out more insu/);
    assert.match(
      written(2),
      /insulin tells the liver and muscle to store sugar, so the level comes down/,
    );
    assert.match(written(3), /back, so insulin fades: its work turned it down/);
    assert.match(written(4), /starts to fall, so glucagon rises/);
    assert.match(written(5), /the level is back, so glucagon fades/);
    // Between counts it says what is under way.
    assert.match(written(0.25), /a meal: sugar comes in/);
    assert.match(written(3.25), /hours later/);
    for (const course of counts(B.LAST, 2)) {
      assert.doesNotMatch(
        written(course),
        /diabet|inject|dose|treat|key|unlock|danger/i,
      );
    }
  });

  void test("the sugar at rest is clear of other sugar, of the hormones and of the arrows, and stored in its organ", () => {
    for (const course of WHOLE) {
      const dots = STORES.flatMap((s) => loops(course, s, "dots").map(middle));
      const marks = (["insulin", "glucagon"] as const).flatMap((h) =>
        B.messengersAt(course, h).map((m) => m.at),
      );
      for (const [i, p] of dots.entries()) {
        for (const q of dots.slice(i + 1)) {
          assert.ok(apart(p, q) > 0.25, `${course}: two dots touch`);
        }
        for (const q of marks) {
          assert.ok(apart(p, q) > 0.28, `${course}: ${p.join(" ")} on a mark`);
        }
        for (const m of [...of(course, "heads"), ...of(course, "shafts")]) {
          assert.ok(!inside(m, p), `${course}: ${p.join(" ")} on an arrow`);
        }
      }
      for (const [i, p] of marks.entries()) {
        for (const q of marks.slice(i + 1)) {
          assert.ok(apart(p, q) > 0.29, `${course}: two hormones touch`);
        }
        for (const m of of(course, "heads")) {
          assert.ok(!inside(m, p), `${course}: a hormone on an arrow`);
        }
      }
      for (const [store, organ] of [
        ["liverStore", "liver"],
        ["muscleStore", "muscle"],
      ] as const) {
        const [body] = loops(course, organ, "body");
        for (const l of loops(course, store, "rims")) {
          assert.ok(l.every((p) => insideOf(body!, p)));
        }
      }
    }
  });

  void test("no line of words touches another, or a shape it isn't written on", () => {
    for (const course of counts(B.LAST, 2)) {
      const boxes = [
        ["title"],
        ["titleToo"],
        ["insulinLevel", "said"],
        ["glucagonLevel", "said"],
        ["usualRange", "said"],
        ["mass0"],
        ["mass1"],
        ["molar0"],
        ["molar1"],
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((h) => [`hour${h}`]),
        ["pancreasSaid"],
        ["gutSaid"],
        ["liverSaid"],
        ["muscleSaid"],
        ["brainSaid"],
      ].map((keys) => ({
        key: keys.join("/"),
        x: span(loops(course, ...keys), 0),
        y: span(loops(course, ...keys), 1),
      }));
      const shapes = [
        ["vessel"],
        ["pancreas"],
        ["gut"],
        ["liver"],
        ["muscle"],
        ["brain"],
        ["level"],
        ["column"],
        ["mark"],
        ["hours"],
      ].flatMap((k) => loops(course, ...k));
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[0] > b.x[1] ||
              b.x[0] > a.x[1] ||
              a.y[0] > b.y[1] ||
              b.y[0] > a.y[1],
            `${course}: ${a.key} on ${b.key}`,
          );
        }
        for (const p of shapes.flat()) {
          assert.ok(
            p[0] < a.x[0] - 0.03 ||
              p[0] > a.x[1] + 0.03 ||
              p[1] < a.y[0] - 0.02 ||
              p[1] > a.y[1] + 0.02,
            `${course}: ${a.key} on a shape at ${p.join(" ")}`,
          );
        }
      }
    }
  });
});

/** Whether a point is in a closed line. */
function insideOf(loop: readonly Vec[], [x, y]: Vec): boolean {
  let odd = false;
  for (const [i, a] of loop.entries()) {
    const b = loop[(i + 1) % loop.length]!;
    if (
      a[1] > y !== b[1] > y &&
      x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    ) {
      odd = !odd;
    }
  }
  return odd;
}
