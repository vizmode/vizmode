/**
 * What the placenta does (placenta.ts): the mother from Pregnancy, a lens
 * on one villus, her blood loose round it and the baby's in its vessels,
 * and what crosses between them each way.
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
import { inside } from "../src/cell-geom.ts";
import type { Element } from "../src/draw.ts";
import type { Mark } from "../src/mark.ts";
import type { Vec } from "../src/geometry.ts";
import { markBox } from "../src/mark.ts";
import * as P from "../src/path.ts";
import {
  ARTERY_X,
  BABYS_WAY_X,
  CELL_R,
  CROSSINGS,
  GIVES_UP,
  KNOB,
  LANES,
  LAYER_LINE,
  LAST,
  LENS_AT,
  LIMB_X,
  LOOP,
  PLACENTA_AT,
  PLACENTA_BOUNDS,
  PLATE_Y,
  RING,
  TAKES_UP,
  VEIN_X,
  VILLUS,
  WALL_Y,
  WEEK,
  babysCells,
  crossingAt,
  drawPlacenta,
  inAt,
  mothersCells,
  outAt,
} from "../src/placenta.ts";
import { pregnancyBuild, pregnancyPlaces } from "../src/pregnancy.ts";

/** How far a point is from the baby's vessel's middle line. */
function offVessel(p: Vec): number {
  let best = Infinity;
  for (let i = 1; i < LOOP.length; i++) {
    const [a, b] = [LOOP[i - 1]!, LOOP[i]!];
    const d: Vec = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) /
          (d[0] * d[0] + d[1] * d[1]),
      ),
    );
    best = Math.min(
      best,
      Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]),
    );
  }
  return best;
}
const inVillus = (p: Vec): boolean => inside(VILLUS, p);

/** How far a point is from a crossing's way, from where it starts to where it ends. */
function offWay(p: Vec, way: { from: Vec; to: Vec }): number {
  const [a, b] = [way.from, way.to];
  const d: Vec = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) /
        (d[0] * d[0] + d[1] * d[1]),
    ),
  );
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const apart = (a: Box, b: Box): boolean =>
  a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
/** Whether a box stays off a round cell, given by its own box. */
function offCell(a: Box, cell: Box): boolean {
  const [cx, cy, r] = [
    (cell.x0 + cell.x1) / 2,
    (cell.y0 + cell.y1) / 2,
    (cell.x1 - cell.x0) / 2,
  ];
  const dx = Math.max(a.x0 - cx, 0, cx - a.x1);
  const dy = Math.max(a.y0 - cy, 0, cy - a.y1);
  return Math.hypot(dx, dy) > r;
}
/** The boxes of a drawing's marks, each the union of those under one key up to the match. */
function boxesBy(marks: readonly Mark[], pattern: RegExp): Map<string, Box> {
  const out = new Map<string, Box>();
  for (const m of marks) {
    const hit = pattern.exec(m.key);
    if (hit === null || m.key.endsWith("~halo")) {
      continue;
    }
    const b = markBox(m);
    const was = out.get(hit[0]);
    out.set(
      hit[0],
      was === undefined
        ? { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }
        : {
            x0: Math.min(was.x0, b.x0),
            y0: Math.min(was.y0, b.y0),
            x1: Math.max(was.x1, b.x1),
            y1: Math.max(was.y1, b.y1),
          },
    );
  }
  return out;
}
const KINDS = "oxygen|sugar|carbonDioxide|urea";

void suite(
  "what the placenta does: her blood round a villus, the baby's in its vessels, and what crosses each way",
  () => {
    void test("draws at every quarter count within its bounds, which fit the frame's height", () => {
      assert.ok(PLACENTA_BOUNDS[3] - PLACENTA_BOUNDS[1] <= 9 - 1.1);
      for (const course of counts(LAST, 4)) {
        const f = draw("Placenta", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= PLACENTA_BOUNDS[0] - 1e-6 &&
              b.x1 <= PLACENTA_BOUNDS[2] + 1e-6 &&
              b.y0 >= PLACENTA_BOUNDS[1] - 1e-6 &&
              b.y1 <= PLACENTA_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Placenta", course), []);
      }
    });

    void test("a count outside its course is refused by name, and a part not drawn yet says when it is", () => {
      assert.deepEqual(refusalsAstray("Placenta", LAST), []);
    });

    void test("the mother is Pregnancy's at 36 weeks, and the lens's ring is on her placenta", () => {
      const f = draw("Placenta", { course: 1 });
      const placenta = marksOf(f, "pregnancy").filter((m) =>
        m.key.split("/").includes("placenta"),
      );
      assert.ok(placenta.length > 0);
      assert.equal(marksOf(f, "scaleBar").length, 0);
      const places = pregnancyPlaces(pregnancyBuild({ week: WEEK }));
      assert.ok(
        Math.hypot(
          PLACENTA_AT[0] - places.placenta[0],
          PLACENTA_AT[1] - places.placenta[1],
        ) < 1,
      );
      assert.deepEqual(RING.at, PLACENTA_AT);
    });

    void test("the two bloods are told apart by where they lie: the baby's cells in its vessel in the villus, hers loose outside it", () => {
      for (const c of counts(LAST, 8)) {
        for (const { at } of babysCells(c)) {
          assert.ok(offVessel(at) < 0.05, `${c} ${at.join(",")}`);
          assert.ok(at[1] > PLATE_Y || inVillus(at), `${c} ${at.join(",")}`);
        }
        for (const { at } of mothersCells(c)) {
          assert.ok(!inVillus(at), `${c} ${at.join(",")}`);
          assert.ok(offVessel(at) > 0.4, `${c} ${at.join(",")}`);
          assert.ok(at[1] < PLATE_Y - 0.1, `${c} ${at.join(",")}`);
          assert.ok(at[1] > WALL_Y - 0.5, `${c} ${at.join(",")}`);
          assert.ok(Math.hypot(...at) < LENS_AT.r, `${c} ${at.join(",")}`);
        }
      }
    });

    void test("the cord the right way round: the baby's blood comes down spent and goes back up to the baby rich", () => {
      // The vessel starts at the plate on the left, coming from the
      // cord's arteries, and ends there on the right, going to its vein.
      assert.ok(LOOP[0]![0] < 0 && LOOP[0]![1] > PLATE_Y);
      assert.ok(LOOP.at(-1)![0] > 0 && LOOP.at(-1)![1] > PLATE_Y);
      for (const c of counts(LAST, 8)) {
        for (const { at, o } of babysCells(c)) {
          if (at[1] > KNOB[1] + 0.6) {
            assert.equal(o > 0.5, at[0] > 0, `${c} ${at.join(",")}`);
          }
        }
      }
      assert.ok(Math.abs(LOOP[0]![0]) === LIMB_X);
      const texts = (els: readonly Element[]): string[] =>
        els.flatMap((e) =>
          e.kind === "text"
            ? [e.text]
            : e.kind === "group"
              ? texts(e.children)
              : [],
        );
      const words = texts(drawPlacenta({ course: 1 }));
      assert.ok(
        words.includes(
          "the cord's vein takes blood rich in oxygen to the baby",
        ),
        words.join("; "),
      );
      assert.ok(
        words.includes("and its two arteries bring the spent blood back"),
      );
    });

    void test("what crosses goes from its source to its target, in at 2 and out at 3, both at 4, spread along its way at the whole counts", () => {
      const lumen = (p: Vec): boolean => offVessel(p) < 0.2;
      for (const [kind, way] of Object.entries(CROSSINGS)) {
        const into = kind === "oxygen" || kind === "sugar" ? "baby" : "mother";
        const [from, to] = [way.from, way.to];
        assert.equal(lumen(to), into === "baby", kind);
        assert.equal(lumen(from), into === "mother", kind);
        assert.equal(inVillus(from), into === "mother", kind);
        assert.equal(inVillus(to), into === "baby", kind);
        const there = into === "baby" ? inAt : outAt;
        for (const c of [0, 1, 2, 3, 4]) {
          const shown =
            marksOf(draw("Placenta", { course: c }), kind).length > 0;
          assert.equal(
            shown,
            into === "baby" ? c === 2 || c === 4 : c >= 3,
            `${kind} ${c}`,
          );
          assert.equal(there(c) > 0.5, shown, `${kind} ${c}`);
          if (shown) {
            // Seen out in her blood, and shrinking to nothing as they
            // pass the layer into the vessel or growing out of it.
            const along = crossingAt(kind as keyof typeof CROSSINGS, c);
            const seen = along.filter((m) => m.u > 0.5);
            assert.ok(seen.length >= 2, `${kind} ${c}`);
            for (const m of seen) {
              assert.ok(!inVillus(m.at), `${kind} ${c}`);
            }
            for (const m of along.filter((m) => inVillus(m.at))) {
              assert.ok(m.s < 0.5 * Math.max(...seen.map((x) => x.s)));
            }
          }
        }
        // Between the counts they move on, toward the target.
        const d = (c: number) =>
          crossingAt(kind as keyof typeof CROSSINGS, c).map((m) =>
            Math.hypot(m.at[0] - to[0], m.at[1] - to[1]),
          );
        const [a, b] = [d(2), d(2.1)];
        assert.ok(
          a.some((x, i) => b[i]! < x),
          kind,
        );
      }
    });

    void test("a cell's color changes only where oxygen crosses: the baby's turn red as they pass it, and hers lose their red", () => {
      assert.ok(TAKES_UP[0] < TAKES_UP[1] && GIVES_UP[0] < GIVES_UP[1]);
      const changed = { baby: 0, mother: 0 };
      for (let c = 0; c < LAST; c += 0.02) {
        for (const [who, cells] of [
          ["baby", babysCells],
          ["mother", mothersCells],
        ] as const) {
          const after = new Map(cells(c + 0.02).map((x) => [x.id, x]));
          for (const x of cells(c)) {
            const y = after.get(x.id);
            // A cell that wraps round to the start of its way is a new one.
            if (
              y === undefined ||
              Math.hypot(y.at[0] - x.at[0], y.at[1] - x.at[1]) > 0.2
            ) {
              continue;
            }
            if (Math.abs(y.o - x.o) > 1e-9) {
              changed[who] += 1;
              const mid: Vec = [
                (x.at[0] + y.at[0]) / 2,
                (x.at[1] + y.at[1]) / 2,
              ];
              assert.ok(
                offWay(mid, CROSSINGS.oxygen) < 0.45,
                `${who} ${x.id} at ${c}: ${mid.join(",")}`,
              );
              // Only one way: the baby's gain, hers lose.
              assert.equal(y.o > x.o, who === "baby", `${who} ${x.id} at ${c}`);
            }
          }
        }
      }
      assert.ok(changed.baby > 0 && changed.mother > 0);
    });

    void test("her blood comes from the artery round under the villus and up its side to the plate, and back down to the vein, its two lanes apart", () => {
      for (const lane of LANES) {
        assert.ok(
          Math.abs(lane[0]![0] - ARTERY_X) < 1e-9 && lane[0]![1] < WALL_Y,
        );
        assert.ok(
          Math.abs(lane.at(-1)![0] - VEIN_X) < 0.1 && lane.at(-1)![1] < WALL_Y,
        );
        const paths = P.smooth(lane);
        for (let i = 0; i <= 200; i++) {
          const q = P.pointAt(paths, i / 200)!;
          assert.ok(!inVillus(q), q.join(","));
          assert.ok(q[1] < PLATE_Y - 0.1, q.join(","));
          assert.ok(Math.hypot(...q) < LENS_AT.r - 0.2, q.join(","));
        }
      }
      // Under the villus's end and up beside it, the near lane round it.
      const [near, far] = LANES.map((l) => P.smooth(l));
      const along = (p: P.Path) =>
        Array.from({ length: 301 }, (_, i) => P.pointAt(p, i / 300)!);
      const [a, b] = [along(near!), along(far!)];
      assert.ok(a.some(([x, y]) => Math.abs(x) < 0.1 && y < KNOB[1] - 0.92));
      assert.ok(a.some(([x, y]) => x > 0.6 && y > PLATE_Y - 0.4));
      // Apart but where they leave the artery and reach the vein.
      for (const q of a) {
        if (q[1] < WALL_Y + 0.45) {
          continue;
        }
        const gap = Math.min(
          ...b.map((r) => Math.hypot(r[0] - q[0], r[1] - q[1])),
        );
        assert.ok(gap > 0.25, `${q.join(",")}: ${gap}`);
      }
    });

    void test("the layer runs unbroken from the plate round the villus and back to the plate, and the arrows in the plate stand beside the vessels", () => {
      assert.equal(LAYER_LINE[0]![1], PLATE_Y);
      assert.equal(LAYER_LINE.at(-1)![1], PLATE_Y);
      for (const q of VILLUS) {
        if (q[1] < PLATE_Y) {
          assert.ok(
            LAYER_LINE.some((r) => r[0] === q[0] && r[1] === q[1]),
            q.join(","),
          );
        }
      }
      for (const c of counts(LAST, 8)) {
        for (const { at } of babysCells(c).filter(({ at }) => at[1] > 1.95)) {
          assert.ok(
            Math.abs(at[0]) + 0.12 < BABYS_WAY_X - 0.06,
            `${c} ${at.join(",")}`,
          );
        }
      }
    });

    void test("what crosses is drawn large, each named beside its marks, and covers no cell and no name", () => {
      // Each mark at least as large as a cell, along a way at least five
      // cells long out to the vessel.
      const big = draw("Placenta", { course: 4 });
      const cell = [
        ...boxesBy(big.marks, /\/mothersCells\/[^/]+\/body/).values(),
      ][0]!;
      for (const kind of KINDS.split("|")) {
        const marks = [
          ...boxesBy(big.marks, new RegExp(`/${kind}/m\\d+/`)).values(),
        ];
        const widest = Math.max(
          ...marks.map((b) => Math.max(b.x1 - b.x0, b.y1 - b.y0)),
        );
        assert.ok(widest >= cell.x1 - cell.x0, `${kind} ${widest}`);
        const { from, to } = CROSSINGS[kind as keyof typeof CROSSINGS];
        assert.ok(
          Math.hypot(to[0] - from[0], to[1] - from[1]) >= 5 * 2 * CELL_R,
          kind,
        );
      }
      for (let k = 0; k <= 50; k++) {
        const c = 2 + (k * (LAST - 2)) / 50;
        const f = draw("Placenta", { course: c });
        const cells = [
          ...boxesBy(f.marks, /\/(mothers|babys)Cells\/[^/]+\/body/).values(),
        ];
        const marks = boxesBy(f.marks, new RegExp(`/(${KINDS})/m\\d+/`));
        const heads = boxesBy(f.marks, new RegExp(`/(${KINDS})/way/heads`));
        const names = boxesBy(
          f.marks,
          new RegExp(`/(${KINDS})Words/words/line\\d+/`),
        );
        const words = boxesBy(f.marks, /\/\w+Words\/(words\/)?line\d+\//);
        assert.ok(names.size > 0, `${c}`);
        for (const [what, b] of [...marks, ...heads, ...names]) {
          for (const x of cells) {
            assert.ok(offCell(b, x), `${c}: ${what} on a cell`);
          }
        }
        for (const [what, b] of [...marks, ...names]) {
          for (const [other, w] of words) {
            if (other !== what) {
              assert.ok(apart(b, w), `${c}: ${what} on ${other}`);
            }
          }
        }
        // Each name stands over its own marks, nearer them than any other's.
        for (const [name, b] of names) {
          const kind = /\/(\w+)Words\//.exec(name)![1]!;
          const off = (x: Box): number =>
            Math.hypot(
              (x.x0 + x.x1 - b.x0 - b.x1) / 2,
              (x.y0 + x.y1 - b.y0 - b.y1) / 2,
            );
          const nearest = [...marks].sort(
            ([, x], [, y]) => off(x) - off(y),
          )[0]!;
          assert.ok(nearest[0].includes(`/${kind}/`), `${c}: ${name}`);
        }
      }
      // The leaders start clear of their words, by a little more than a line's width.
      const f = draw("Placenta", { course: 1 });
      for (const what of ["vessel", "layer"]) {
        const leader = [
          ...boxesBy(f.marks, new RegExp(`/${what}Leader`)).values(),
        ][0]!;
        for (const [line, w] of boxesBy(
          f.marks,
          new RegExp(`/${what}Words/line\\d+/`),
        )) {
          const m = 0.05;
          assert.ok(
            apart(
              {
                x0: leader.x0 - m,
                y0: leader.y0 - m,
                x1: leader.x1 + m,
                y1: leader.y1 + m,
              },
              w,
            ),
            line,
          );
        }
      }
    });

    void test("the villus hangs from the plate, its vessel inside it, and the mother's blood comes in and drains through the womb's wall", () => {
      const vessel = P.polyline(LOOP);
      for (let i = 0; i <= 100; i++) {
        const p = P.pointAt(vessel, i / 100)!;
        if (p[1] < PLATE_Y - 0.05) {
          assert.ok(inVillus(p), p.join(","));
        }
      }
      assert.ok(Math.min(...VILLUS.map(([, y]) => y)) > WALL_Y + 0.3);
      assert.ok(Math.max(...VILLUS.map(([, y]) => y)) >= PLATE_Y);
    });
  },
);
