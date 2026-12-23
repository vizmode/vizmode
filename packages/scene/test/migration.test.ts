/**
 * A bird's migration (migration.ts): the sky's arithmetic it is drawn
 * from, the bird heading the season's way, each cue drawn from its count
 * and labels on what they name, and the cues worked out for where the
 * bird is: the pole as high as its latitude, the field's dip steeper
 * north, the stars seen only by night.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  marksOf,
  refusalsAstray,
} from "./drawn.ts";
import { exactMarkBox, markBox } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import type { Box } from "../src/geometry.ts";
import {
  dayLength,
  declination,
  dip,
  GROUND_TILT,
  MIGRATION_BOUNDS,
  sunAt,
} from "../src/migration.ts";

const LAST = 4;
const center = (f: Frame, key: string): [number, number] => {
  const b = markBox(f.marks.find((m) => m.key.endsWith(key))!);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
};
const near = (a: number, b: number, by: number): boolean =>
  Math.abs(a - b) < by;

void suite(
  "a bird's migration: when to go by the day's length, and which way by the sun, the stars and the field",
  () => {
    void test("the sky's arithmetic gives what the almanac does", () => {
      // About the equinoxes, twelve hours of light everywhere.
      assert.ok(near(declination(79), 0, 1));
      assert.ok(near(dayLength(45, 79), 12, 0.2));
      assert.ok(near(dayLength(0, 172), 12, 1e-9));
      // Midsummer at 56 degrees north is 17.3 hours and midwinter 6.7 by
      // the sunrise equation, which leaves out the minutes refraction adds.
      assert.ok(near(dayLength(56, 172), 17.33, 0.05));
      assert.ok(near(dayLength(56, 355), 6.67, 0.05));
      // At noon the sun stands due south of a bird north of the tropics.
      assert.ok(near(sunAt(45, 258, 12).azimuth, 180, 1e-6));
      assert.ok(near(sunAt(45, 79, 12).altitude, 45, 1));
      // The dip is level at the equator, 63.4 degrees at 45, steep at the pole.
      assert.equal(dip(0), 0);
      assert.ok(near(dip(45), 63.43, 0.01));
      assert.ok(dip(80) > 84);
    });

    void test("draws at every quarter count, by day and by night, in both seasons, within its bounds", () => {
      for (const course of counts(LAST, 4)) {
        for (const also of [{}, { season: "spring", along: 0.5, hour: 23 }]) {
          const f = draw("Migration", { course, ...also });
          assert.deepEqual(
            issues(f).filter((i) => !i.includes("both anchors and keyed")),
            [],
            `${course} ${JSON.stringify(also)}`,
          );
          for (const m of f.marks) {
            const b = markBox(m);
            assert.ok(
              b.x0 >= MIGRATION_BOUNDS[0] - 1e-6 &&
                b.x1 <= MIGRATION_BOUNDS[2] + 1e-6 &&
                b.y0 >= MIGRATION_BOUNDS[1] - 1e-6 &&
                b.y1 <= MIGRATION_BOUNDS[3] + 1e-6,
              `${course} ${m.key}`,
            );
          }
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Migration", course), []);
        assert.deepEqual(
          labelsAstray("Migration", course, { season: "spring", hour: 22 }),
          [],
        );
      }
    });

    void test("a count outside its course is refused by name, and each cue's part says which count draws it", () => {
      assert.deepEqual(refusalsAstray("Migration", LAST), []);
    });

    void test("the bird heads south in autumn and north in spring, its head before its tail", () => {
      for (const along of [0, 0.3, 0.7, 1]) {
        const autumn = draw("Migration", { along });
        assert.ok(
          center(autumn, "/migrant/head")[1] <
            center(autumn, "/migrant/tail")[1],
          `${along}`,
        );
        const spring = draw("Migration", { season: "spring", along });
        assert.ok(
          center(spring, "/migrant/head")[1] >
            center(spring, "/migrant/tail")[1],
          `${along}`,
        );
      }
    });

    void test("the days shorten in autumn and lengthen in spring, where the bird leaves", () => {
      const words = (f: Frame) =>
        f.marks.filter((m) => m.key.endsWith("/caption")).length;
      assert.equal(words(draw("Migration", { course: 0 })), 0);
      for (const [season, slope] of [
        ["autumn", -1],
        ["spring", 1],
      ] as const) {
        const f = draw("Migration", { course: 1, season });
        const [, y] = center(f, "/today/dot");
        const arrow = marksOf(f, "shortening");
        const tip = center(f, "/shortening/point");
        assert.ok(arrow.length > 0);
        assert.equal(Math.sign(tip[1] - y), slope, season);
      }
    });

    void test("the pole stands higher over the horizon the farther north the bird is", () => {
      const height = (along: number): number => {
        const f = draw("Migration", { course: 3, along, hour: 23 });
        return (
          center(f, "/pole/star")[1] - center(f, "/starCompass/horizon")[1]
        );
      };
      assert.ok(height(0) > height(0.5) && height(0.5) > height(1));
    });

    void test("the field dips into the ground more steeply the farther north the bird is", () => {
      const slope = (along: number): number => {
        const f = draw("Migration", { course: 4, along });
        const shaft = markBox(
          f.marks.find((m) => m.key.endsWith("/field/shaft"))!,
        );
        return (shaft.y1 - shaft.y0) / (shaft.x1 - shaft.x0);
      };
      assert.ok(slope(0) > slope(0.5) && slope(0.5) > slope(1));
    });

    void test("each compass's heading arrow points the way the bird on the map flies", () => {
      // Measured on the shapes themselves, not their boxes, which a turn
      // shifts: the bird from its body's middle to its head's, an arrow
      // along its shaft, the way its point lies.
      const middle = (f: Frame, key: string): [number, number] => {
        const b = exactMarkBox(f.marks.find((m) => m.key.endsWith(key))!);
        return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      };
      const arrow = (f: Frame, key: string): [number, number] => {
        const shaft = exactMarkBox(
          f.marks.find((m) => m.key.endsWith(`${key}/shaft`))!,
        );
        const tip = center(f, `${key}/point`);
        const mid = middle(f, `${key}/shaft`);
        return [
          Math.sign(tip[0] - mid[0]) * (shaft.x1 - shaft.x0),
          Math.sign(tip[1] - mid[1]) * (shaft.y1 - shaft.y0),
        ];
      };
      const cos = (u: [number, number], v: [number, number]): number =>
        (u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v);
      for (const season of ["autumn", "spring"] as const) {
        for (const along of [0, 0.25, 0.5, 0.75, 1]) {
          const f = draw("Migration", { course: 4, season, along, hour: 21 });
          const what = `${season} ${along}`;
          const head = middle(f, "/migrant/head");
          const body = middle(f, "/migrant/body");
          const flies: [number, number] = [
            head[0] - body[0],
            head[1] - body[1],
          ];
          // From above, the sun's rose: the same way.
          const sun = arrow(f, "/sunCompass/heading");
          assert.ok(cos(sun, flies) > 0.999, what);
          // Across the ground facing north, the stars': the same way, a
          // way across it drawn shorter.
          const star = arrow(f, "/starCompass/heading");
          assert.ok(cos([star[0], star[1] / GROUND_TILT], flies) > 0.999, what);
          // Along the ground, north to the right, the field's: as far
          // north or south as it goes.
          const field = arrow(f, "/dipAt/heading");
          assert.ok(Math.abs(field[1]) < 1e-9, what);
          assert.equal(Math.sign(field[0]), Math.sign(flies[1]), what);
        }
      }
    });

    void test("the day's length is read where and when the bird leaves, however far it has flown", () => {
      const when = (f: Frame): string =>
        JSON.stringify(
          f.marks
            .filter((m) => m.key.includes("/when/"))
            .map((m) => [m.key, m.path, m.matrix, m.fill, m.glyph]),
        );
      for (const season of ["autumn", "spring"] as const) {
        const first = when(draw("Migration", { course: 1, season }));
        for (const along of [0.25, 0.5, 0.75, 1]) {
          assert.equal(
            when(draw("Migration", { course: 1, season, along })),
            first,
            `${season} ${along}`,
          );
        }
      }
    });

    void test("no words in a panel come near its edge", () => {
      // A tenth of a unit, as laid out, inside the panel's frame.
      const margin = 0.1 * 0.92;
      for (const season of ["autumn", "spring"] as const) {
        for (const along of [0, 0.5, 1]) {
          for (const hour of [9, 21]) {
            const f = draw("Migration", { course: 4, season, along, hour });
            for (const panel of [
              "when",
              "sunCompass",
              "starCompass",
              "magneticCompass",
            ]) {
              const box = markBox(
                f.marks.find((m) => m.key.endsWith(`/${panel}/panel`))!,
              );
              const words = f.marks.filter(
                (m) =>
                  m.textSize !== undefined &&
                  m.key.includes(`/${panel}/`) &&
                  !m.key.includes("~halo"),
              );
              assert.ok(words.length > 0, panel);
              for (const m of words) {
                const b = markBox(m);
                assert.ok(
                  b.x0 >= box.x0 + margin &&
                    b.x1 <= box.x1 - margin &&
                    b.y0 >= box.y0 + margin &&
                    b.y1 <= box.y1 - margin,
                  `${season} ${along} ${hour} ${m.key}`,
                );
              }
            }
          }
        }
      }
    });

    void test("neither place's name meets the bird, wherever it is", () => {
      const meets = (a: Box, b: Box): boolean =>
        a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
      const boxOf = (f: Frame, part: string): Box => {
        const bs = f.marks.filter((m) => m.key.includes(part)).map(markBox);
        assert.ok(bs.length > 0, part);
        return {
          x0: Math.min(...bs.map((b) => b.x0)),
          y0: Math.min(...bs.map((b) => b.y0)),
          x1: Math.max(...bs.map((b) => b.x1)),
          y1: Math.max(...bs.map((b) => b.y1)),
        };
      };
      for (const season of ["autumn", "spring"] as const) {
        for (let i = 0; i <= 20; i++) {
          const f = draw("Migration", { season, along: i / 20 });
          const bird = boxOf(f, "/migrant/");
          for (const word of ["/breedsWord", "/wintersWord"]) {
            assert.ok(
              !meets(boxOf(f, word), bird),
              `${season} ${i / 20} ${word}`,
            );
          }
        }
      }
    });

    void test("the stars are faint by day and bright by night", () => {
      const sky = (hour: number): number =>
        Math.max(
          ...marksOf(draw("Migration", { course: 3, hour }), "stars").map(
            (m) => m.opacity,
          ),
        );
      assert.ok(sky(12) < 0.5);
      assert.equal(sky(23), 1);
    });
  },
);
