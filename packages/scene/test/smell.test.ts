/**
 * How smell works (smell.ts): the head cut from the side, the smelling
 * patch and a lens on it, each cell's one kind of receptor meeting its
 * kind at one spot in the bulb, and two odors as two patterns.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
} from "./drawn.ts";
import { parseColor } from "../src/color.ts";
import { markBox } from "../src/mark.ts";
import type { Mark } from "../src/mark.ts";
import {
  BONE_Y,
  BULB_AT,
  LENS_AT,
  RING,
  onwardOf,
  inHead,
  CELL_KINDS,
  FROM_MOUTH,
  GLOM_R,
  GLOM_X,
  HOLE_W,
  HOLE_X,
  KINDS,
  LAST,
  ODORS,
  PALATE,
  PATCH,
  SMELL_BOUNDS,
  SNIFFED,
  fiberOf,
  kindLitAt,
} from "../src/smell.ts";

const within = (f: ReturnType<typeof draw>, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

void suite(
  "how smell works: the smelling patch, its cells' kinds meeting in the bulb, and two odors as two patterns",
  () => {
    void test("draws at every quarter count within its bounds, which fit the frame's height", () => {
      assert.ok(SMELL_BOUNDS[3] - SMELL_BOUNDS[1] <= 9);
      for (const course of counts(LAST, 4)) {
        const f = draw("Smell", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= SMELL_BOUNDS[0] - 1e-6 &&
              b.x1 <= SMELL_BOUNDS[2] + 1e-6 &&
              b.y0 >= SMELL_BOUNDS[1] - 1e-6 &&
              b.y1 <= SMELL_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Smell", course), []);
      }
    });

    void test("a count outside its course is refused by name", () => {
      assert.deepEqual(refusalsAstray("Smell", LAST), []);
    });

    void test("every cell's fiber rises through a hole in the bone to its own kind's spot, and the cells of a kind lie apart", () => {
      for (const [kind] of KINDS.entries()) {
        const cells = CELL_KINDS.flatMap((k, i) => (k === kind ? [i] : []));
        assert.ok(cells.length >= 2, `${kind}`);
        assert.ok(cells.every((i, j) => j === 0 || i - cells[j - 1]! > 1));
      }
      for (const [i, kind] of CELL_KINDS.entries()) {
        const f = fiberOf(i);
        const end = f.at(-1)!;
        assert.ok(Math.abs(end[0] - GLOM_X[kind]) < GLOM_R, `${i}`);
        for (const [x, y] of f.filter(([, y]) => y > BONE_Y[0] - 0.1)) {
          if (y < BONE_Y[1] + 0.1) {
            assert.ok(
              HOLE_X.some((h) => Math.abs(x - h) < HOLE_W / 2),
              `${i} ${x}`,
            );
          }
        }
      }
    });

    void test("each odor stirs several kinds and the two share one, lit at 3 and at 4", () => {
      const [a, b] = ODORS.map((o) => new Set<number>(o.kinds));
      assert.ok(a!.size >= 2 && b!.size >= 2);
      assert.equal([...a!].filter((k) => b!.has(k)).length, 1);
      for (const [course, lit] of [
        [2, new Set<number>()],
        [3, a!],
        [4, b!],
      ] as const) {
        for (const [kind] of KINDS.entries()) {
          assert.equal(
            kindLitAt(course, kind),
            lit.has(kind) ? 1 : 0,
            `${course} ${kind}`,
          );
        }
      }
    });

    void test("the throat ends at the neck's cut, never below it", () => {
      for (const course of [0, 5]) {
        const f = draw("Smell", { course });
        const ys = (part: string): number[] =>
          within(f, part)
            .filter((m) => m.key.endsWith(`/${part}`))
            .flatMap((m) =>
              outlines(m)
                .flat()
                .map(([, y]) => y),
            );
        const cut = Math.max(...ys("face"));
        assert.ok(ys("throat").length > 0);
        assert.ok(Math.max(...ys("throat")) <= cut + 1e-3, `${course}`);
      }
    });

    void test("the lens's lines start on a ring drawn round the patch and the bulb", () => {
      for (const p of [...PATCH, BULB_AT]) {
        const q = inHead(p);
        assert.ok(
          Math.hypot(q[0] - RING.at[0], q[1] - RING.at[1]) < RING.r - 0.05,
          p.join(", "),
        );
      }
      assert.equal(within(draw("Smell", { course: 0 }), "ring").length, 0);
      const f = draw("Smell", { course: 1 });
      const [ring] = within(f, "ring");
      const o = outlines(ring!).flat();
      const span = (d: number): [number, number] => [
        Math.min(...o.map((p) => p[d]!)),
        Math.max(...o.map((p) => p[d]!)),
      ];
      const at = [0, 1].map((d) => (span(d)[0] + span(d)[1]) / 2);
      const r = (span(0)[1] - span(0)[0]) / 2;
      for (const key of ["a", "b"]) {
        const [m] = within(f, "toPatch").filter((x) =>
          x.key.endsWith(`/${key}`),
        );
        const [start] = outlines(m!)[0]!;
        assert.ok(
          Math.abs(Math.hypot(start![0] - at[0]!, start![1] - at[1]!) - r) <
            0.02 * r,
          key,
        );
      }
    });

    void test("each spot's mitral fiber goes on as far as the others, all of it inside the lens, lit with its kind at 5, from its spot on", () => {
      const lengths = GLOM_X.map((x) => {
        const pts = onwardOf(x);
        for (const p of pts)
          assert.ok(Math.hypot(p[0], p[1]) < LENS_AT.r - 0.1, `${x}`);
        return pts
          .slice(1)
          .reduce(
            (t, p, i) => t + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]),
            0,
          );
      });
      assert.ok(lengths.every((l) => Math.abs(l - lengths[0]!) < 1e-9));
      const signal = parseColor("#f08a00");
      const f = draw("Smell", { course: 5 });
      for (const [kind] of KINDS.entries()) {
        for (const part of [`reach${kind}`, `relay${kind}`, `onward${kind}`]) {
          const [m] = within(f, "mitral").filter((x) =>
            x.key.endsWith(`/${part}`),
          );
          const color = (m!.fill ?? m!.stroke)!;
          const same = [0, 1, 2].every(
            (i) => Math.abs(color[i]! - signal[i]!) < 1e-3,
          );
          assert.equal(same, kindLitAt(5, kind) > 0.5, part);
        }
      }
    });

    void test("one odor is sniffed in from before the nose and the other comes from the mouth round behind the palate, both to the patch", () => {
      const patch = PATCH[1]!;
      const near = (p: readonly [number, number]) =>
        Math.hypot(p[0] - patch[0], p[1] - patch[1]) < 0.35;
      assert.ok(near(SNIFFED.at(-1)!) && near(FROM_MOUTH.at(-1)!));
      assert.ok(SNIFFED[0]![0] > 2.9);
      const back = PALATE.at(-1)!;
      assert.ok(FROM_MOUTH[0]![1] < PALATE[1]![1]);
      assert.ok(Math.min(...FROM_MOUTH.map(([x]) => x)) < back[0] - 0.1);
      assert.ok(Math.min(...FROM_MOUTH.map(([, y]) => y)) < back[1]);
      assert.equal(within(draw("Smell", { course: 2 }), "sniffed").length, 0);
      assert.ok(within(draw("Smell", { course: 3 }), "sniffed").length > 0);
      assert.equal(within(draw("Smell", { course: 3 }), "fromMouth").length, 0);
      assert.ok(within(draw("Smell", { course: 4 }), "fromMouth").length > 0);
    });
  },
);
