/**
 * A heart beating (beating-heart.ts): blood goes through no valve that
 * isn't open, all four are shut at each sound, both sides do the same at
 * the same time, and the marked drop goes by the right side, the lungs and
 * the left side in that order.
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
} from "./drawn.ts";
import * as H from "../src/beating-heart.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import type { RGBA } from "../src/color.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "BeatingHeart";
const LAST = H.HEART_STEPS.length - 1;
const SIDES = ["right", "left"] as const;
const DOORS = ["inlet", "outlet"] as const;
const VALVES = {
  inlet: ["tricuspidValve", "mitralValve"],
  outlet: ["pulmonaryValve", "aorticValve"],
} as const;
const SHUT = [2, 4, 7, 9] as const;

/** The marks at a count whose keys hold every one of these. */
const of = (props: object, ...within: readonly string[]): Mark[] =>
  draw(USE, { ...props }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (ms: readonly Mark[]): Vec[] => ms.flatMap(outlines).flat();
const span = (ms: readonly Mark[], d: 0 | 1): [number, number] => {
  const on = points(ms).map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
/** A part's room, by its outline. */
const room = (course: number, part: string): number => {
  const [o] = of({ course }, part).flatMap(outlines);
  return Math.abs(
    o!.reduce((sum, p, i) => {
      const q = o![(i + 1) % o!.length]!;
      return sum + (p[0] * q[1] - q[0] * p[1]) / 2;
    }, 0),
  );
};
const written = (els: readonly Element[]): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [e.text]
      : e.kind === "group"
        ? written(e.children)
        : [],
  );
const said = (course: number): string[] =>
  written(H.drawHeart({ course, drop: false }));

/** How far a point is above a valve's ring, or nothing where it isn't by it. */
function above(p: Vec, [a, b]: readonly [Vec, Vec]): number | undefined {
  const u = (p[0] - a[0]) / (b[0] - a[0]);
  return u < 0 || u > 1 || Math.abs(p[1] - a[1]) > 0.7
    ? undefined
    : p[1] - (a[1] + u * (b[1] - a[1]));
}
/** The gap between a valve's two free edges. */
const gap = (
  course: number,
  side: (typeof SIDES)[number],
  door: (typeof DOORS)[number],
): number => {
  const [a, b] = H.leavesOf(side, door, H.poseAt(course));
  return Math.hypot(a.at(-1)![0] - b.at(-1)![0], a.at(-1)![1] - b.at(-1)![1]);
};

void suite("a heart beating", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const also of [{}, { drop: true }]) {
      for (const course of counts(LAST, 8)) {
        const wrong = issues(draw(USE, { course, ...also })).filter(
          (i) => !i.includes("both anchors and keyed"),
        );
        assert.deepEqual(wrong, [], `${course}`);
        assert.deepEqual(labelsAstray(USE, course, also), []);
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, LAST), []);
  });

  void test("all four valves are shut at each sound, and never two in a row open", () => {
    for (const course of SHUT) {
      for (const side of SIDES) {
        for (const door of DOORS) {
          assert.ok(
            gap(course, side, door) < 0.02,
            `${course} ${side} ${door}`,
          );
        }
      }
    }
    for (const [course, open] of [
      [0, "inlet"],
      [1, "inlet"],
      [3, "outlet"],
      [5, "inlet"],
      [6, "inlet"],
      [8, "outlet"],
      [10, "inlet"],
    ] as const) {
      for (const side of SIDES) {
        for (const door of DOORS) {
          assert.equal(
            gap(course, side, door) > 0.45,
            door === open,
            `${course} ${side} ${door}`,
          );
        }
      }
    }
    for (const course of counts(LAST, 100)) {
      assert.ok(
        H.inletsAt(course) === 0 || H.outletsAt(course) === 0,
        `${course}: a way straight through`,
      );
    }
  });

  void test("blood goes through a valve only while it is open, and only onward", () => {
    const PER = 200;
    const crossed = { right: [0, 0], left: [0, 0] };
    for (const side of SIDES) {
      let before = new Map<string, Vec>();
      let was = H.poseAt(0);
      for (let i = 0; i < H.BEAT * PER; i++) {
        const now = H.poseAt(i / PER);
        const here = new Map(H.bloodOf(side, now).map((b) => [b.id, b.at]));
        for (const [id, at] of here) {
          const from = before.get(id);
          if (from === undefined) {
            continue;
          }
          for (const [d, door] of DOORS.entries()) {
            const a = above(from, H.ringAt(side, door, was));
            const b = above(at, H.ringAt(side, door, now));
            if (a === undefined || b === undefined || a >= 0 === b >= 0) {
              continue;
            }
            const open = door === "inlet" ? now.inlets : now.outlets;
            assert.ok(open > 0.9, `${i / PER} ${side} ${door}: shut`);
            // Down out of the top rooms, and up out of the lower ones.
            assert.equal(b < 0, door === "inlet", `${i / PER} ${id}: back`);
            crossed[side][d]!++;
          }
        }
        before = here;
        was = now;
      }
    }
    // A whole beat's blood goes in, and as much out, on both sides alike.
    const beat = H.LANES.right.length;
    assert.deepEqual(crossed, { right: [beat, beat], left: [beat, beat] });
  });

  void test("each lower room is round at its walls and at the muscles that stand up in it, and its blood is clear of them", () => {
    for (const course of counts(LAST, 8)) {
      for (const [side, part, blood] of [
        ["right", "rightVentricle", "poorBlood"],
        ["left", "leftVentricle", "richBlood"],
      ] as const) {
        const o = H.poseAt(course);
        const [walls] = of({ course }, part);
        const [muscle] = of({ course }, "muscle");
        const [line] = outlines(walls!);
        // Below its two valves, where its own edge is seen.
        const low = Math.min(
          ...DOORS.flatMap((d) => H.ringAt(side, d, o).map((p) => p[1])),
        );
        const n = line!.length;
        for (const [i, p] of line!.entries()) {
          if (p[1] > low * 0.8 - 0.4) {
            continue;
          }
          const [a, b] = [line![(i + n - 1) % n]!, line![(i + 1) % n]!];
          const [u, v] = [
            [p[0] - a[0], p[1] - a[1]],
            [b[0] - p[0], b[1] - p[1]],
          ] as const;
          const long = Math.hypot(...u) * Math.hypot(...v);
          if (long > 1e-9) {
            const cos = (u[0] * v[0] + u[1] * v[1]) / long;
            assert.ok(cos > 0.6, `${course} ${part}: a corner at ${p}`);
          }
        }
        for (const c of of({ course }, blood, "blood").flatMap(outlines)) {
          const at: Vec = [
            c.reduce((sum, p) => sum + p[0], 0) / c.length,
            c.reduce((sum, p) => sum + p[1], 0) / c.length,
          ];
          // The rest is in the vessels and the top rooms.
          if (at[1] > low * 0.8 - 0.4 || !inside(muscle!, at)) {
            continue;
          }
          for (const p of c) {
            assert.ok(inside(walls!, p), `${course} ${part}: ${at} on muscle`);
          }
        }
      }
    }
    // Two fingers in each, and a string or two from each one's tip.
    assert.equal(of({ course: 0 }, "pillars").flatMap(outlines).length, 4);
  });

  void test("blood is one color through an open valve, from the room into the artery", () => {
    for (const course of [3, 8]) {
      for (const [room, artery] of [
        ["rightVentricle", "pulmonaryArtery"],
        ["leftVentricle", "aorta"],
      ] as const) {
        const [wall] = of({ course }, artery, "wall");
        const [within] = of({ course }, artery, "inside");
        const [lower] = of({ course }, room);
        assert.deepEqual(within!.fill, lower!.fill, artery);
        // Its inside begins in the room, past the end of its wall.
        assert.ok(span([within!], 1)[0] < span([wall!], 1)[0] - 0.05, artery);
      }
    }
  });

  void test("nothing crosses at a sound, and each room holds what it did", () => {
    for (const course of SHUT) {
      for (const by of [0.05, 0.15]) {
        assert.equal(
          H.filledAt(course - by),
          H.filledAt(course + by),
          `${course}`,
        );
      }
    }
    for (const course of counts(LAST, 100)) {
      const [a, b] = [H.filledAt(course), H.filledAt(course + 0.01)];
      if (b > a + 1e-9) {
        assert.ok(H.inletsAt(course + 0.01) > 0, `${course}: fills shut`);
      }
      if (b < a - 1e-9) {
        assert.ok(H.outletsAt(course) > 0.9, `${course}: empties shut`);
      }
    }
  });

  void test("both sides fill together and squeeze together", () => {
    for (const course of [0, 0.5, 1, 2, 3, 4, 4.7]) {
      const [r, l] = ["rightVentricle", "leftVentricle"].map(
        (k) => room(course, k) / room(1, k),
      );
      assert.ok(Math.abs(r! - l!) < 0.12, `${course}: ${r} and ${l}`);
    }
    for (const k of ["rightVentricle", "leftVentricle"]) {
      assert.ok(room(3, k) < 0.65 * room(2, k), k);
      assert.ok(Math.abs(room(4, k) / room(3.5, k) - 1) < 0.01, k);
    }
    for (const k of ["rightAtrium", "leftAtrium"]) {
      // The top rooms squeeze at 1, and fill while the lower ones squeeze.
      assert.ok(room(1, k) < 0.85 * room(0, k), k);
      assert.ok(room(4, k) > 1.2 * room(2, k), k);
    }
    for (const course of counts(H.BEAT, 20).slice(0, -1)) {
      const [r, l] = SIDES.map((s) => H.bloodOf(s, H.poseAt(course)).length);
      assert.equal(r, l, `${course}`);
    }
  });

  void test("three quarters of the filling comes before the top rooms squeeze", () => {
    assert.ok(Math.abs(H.filledAt(0.58) - H.POURED) < 0.02);
    assert.equal(H.filledAt(1), 1);
    const early = H.LANES.right.filter((l) => !l.late).length;
    assert.equal(early / H.LANES.right.length, H.POURED);
    for (const [i, l] of H.LANES.right.entries()) {
      const [from, to] = l.late ? H.CROSSES.topUp(i) : H.CROSSES.pour(i);
      assert.ok(l.late ? from > 5.6 : to < 5.62, `${i}`);
    }
  });

  void test("each sound comes from the two valves that have just shut, as the blood pushes on them", () => {
    for (const course of counts(LAST)) {
      const t = course % H.BEAT;
      for (const [part, at, door] of [
        ["lubSound", 2, "inlet"],
        ["dubSound", 4, "outlet"],
      ] as const) {
        const rings = of({ course }, part);
        assert.equal(rings.length > 0, t === at, `${course} ${part}`);
        for (const [i, side] of SIDES.entries()) {
          const ring = rings.filter((m) => m.key.endsWith(`${side}Ring`));
          if (t !== at) {
            continue;
          }
          const [x0, x1] = span(ring, 0);
          const [y0, y1] = span(ring, 1);
          for (const p of points(of({ course }, VALVES[door][i]!))) {
            assert.ok(p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1);
          }
        }
      }
      assert.equal(of({ course }, "push").length > 0, t === 2 || t === 4);
      assert.equal(of({ course }, "squeeze").length > 0, t === 3);
      const words = said(course).join(" ");
      assert.equal(/\blub\b/.test(words), t === 2);
      assert.equal(/\bdub\b/.test(words), t === 4);
    }
  });

  void test("the marked drop goes by the right side, the lungs and the left side, and changes color between", () => {
    const place = (course: number): string => {
      const { at } = H.dropAt(course);
      const mark = of({ course, drop: true }, "drop", "mark");
      const [x0, x1] = span(mark, 0);
      const [y0, y1] = span(mark, 1);
      const p: Vec = [(x0 + x1) / 2, (y0 + y1) / 2];
      assert.ok(Number.isFinite(at[0]) && mark.length === 1, `${course}`);
      return (
        [
          "superiorVenaCava",
          "rightVentricle",
          "pulmonaryVeins",
          "leftVentricle",
          "aorta",
          "pulmonaryArtery",
        ]
          // The lungs' artery goes in front of the aorta.
          .findLast((k) =>
            of({ course, drop: true }, k).some((m) => inside(m, p)),
          )!
      );
    };
    assert.deepEqual(counts(LAST).map(place), [
      "superiorVenaCava",
      "rightVentricle",
      "rightVentricle",
      "pulmonaryArtery",
      "pulmonaryArtery",
      "pulmonaryVeins",
      "leftVentricle",
      "leftVentricle",
      "aorta",
      "aorta",
      "aorta",
    ]);
    const body = (course: number) =>
      of({ course, drop: true }, "drop", "body")[0]!.fill;
    // In the ring is a drop like the rest of the blood.
    for (const [course, blood] of [
      [1, "poorBlood"],
      [6, "richBlood"],
    ] as const) {
      const [one] = of({ course, drop: true }, "drop", "blood");
      const [rest] = of({ course, drop: true }, blood, "blood");
      assert.deepEqual(one!.fill, rest!.fill);
      const wide = (m: Mark) => {
        const [x0, x1] = span([{ ...m }], 0);
        return x1 - x0;
      };
      const [first] = outlines(rest!);
      const xs = first!.map((p) => p[0]);
      const size = Math.max(...xs) - Math.min(...xs);
      assert.ok(Math.abs(wide(one!) / size - 1) < 0.05);
    }
    assert.deepEqual(body(1), body(4));
    assert.deepEqual(body(5), body(9));
    assert.notDeepEqual(body(4), body(5));
    // It goes through a valve as the rest of the blood does.
    let was = H.dropAt(0);
    for (const course of counts(LAST, 200).slice(1)) {
      const now = H.dropAt(course);
      for (const door of DOORS) {
        if (now.side !== was.side) {
          assert.ok(was.there < 0.01 && now.there < 0.01, "it jumps in sight");
          continue;
        }
        const a = above(
          was.at,
          H.ringAt(was.side, door, H.poseAt(course - 0.005)),
        );
        const b = above(now.at, H.ringAt(now.side, door, H.poseAt(course)));
        if (a !== undefined && b !== undefined && a >= 0 !== b >= 0) {
          const o = H.poseAt(course);
          assert.ok((door === "inlet" ? o.inlets : o.outlets) > 0.9);
          assert.equal(b < 0, door === "inlet");
        }
      }
      was = now;
    }
    for (const course of counts(LAST)) {
      // It doesn't say the drop's second beat is the next one.
      const words = written(H.drawHeart({ course, drop: true }));
      assert.equal(words.includes(H.LATER), course === 5, `${course}`);
      assert.equal(of({ course }, "drop").length, 0);
    }
  });

  void test("the drop's mark, the valves and the sounds' words read in both themes", () => {
    for (const [look, ground] of [
      [DARK, BACKGROUND],
      [LIGHT, LIGHT_BACKGROUND],
    ] as const) {
      for (const course of counts(LAST)) {
        const paint = (m: Mark, c: RGBA): RGBA => paintFor(m, look)(c);
        const props = { course, drop: true };
        const [mark] = of(props, "drop", "mark");
        const [body] = of(props, "drop", "body");
        const got = contrast(
          paint(mark!, mark!.stroke!),
          paint(body!, body!.fill!),
        );
        assert.ok(got >= 3, `${course}: the drop ${got}`);
        for (const [valve, by] of [
          ["tricuspidValve", "rightVentricle"],
          ["mitralValve", "leftVentricle"],
          ["pulmonaryValve", "pulmonaryArtery"],
          ["aorticValve", "aorta"],
        ] as const) {
          const [v] = of(props, valve);
          const b = of(props, by).find((m) => !m.key.endsWith("wall"))!;
          const on = contrast(paint(v!, v!.fill!), paint(b, b.fill!));
          assert.ok(on >= 3, `${course}: ${valve} ${on}`);
        }
        for (const w of of(props, "saying", "line0")) {
          const on = contrast(paint(w, w.fill!), parseColor(ground));
          assert.ok(on >= 3, `${course}: its word ${on}`);
        }
      }
    }
  });

  void test("it says once whose right and left they are, and no line of words touches another, or a shape", () => {
    for (const course of counts(LAST, 4)) {
      const all = said(course).join("; ");
      assert.equal(all.match(/person's right/g)?.length, 1);
      assert.equal(all.match(/person's left/g)?.length, 1);
      const boxes = [
        ...["fromBody", "toBody", "toLungs", "fromLungs"],
        ...["personsRight", "personsLeft", "saying"],
      ].flatMap((key) =>
        ["line0", "line1"].flatMap((line) => {
          const marks = of({ course }, key, line);
          return marks.length === 0
            ? []
            : [{ key, x: span(marks, 0), y: span(marks, 1) }];
        }),
      );
      assert.ok(boxes.length >= 6);
      const shapes = points(
        draw(USE, { course }).marks.filter((m) => !/line\d/.test(m.key)),
      );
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
        const hit = shapes.find(
          (p) =>
            p[0] > a.x[0] - 0.03 &&
            p[0] < a.x[1] + 0.03 &&
            p[1] > a.y[0] - 0.03 &&
            p[1] < a.y[1] + 0.03,
        );
        assert.equal(hit, undefined, `${course}: ${a.key} on a shape`);
      }
    }
    const [r] = [span(of({ course: 0 }, "personsRight"), 0)];
    const [l] = [span(of({ course: 0 }, "personsLeft"), 0)];
    assert.ok(r[1] < l[0], "the person's right is on the picture's left");
  });
});
