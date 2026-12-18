import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { distanceTo, inside } from "../src/cell-geom.ts";
import type { Vec } from "../src/geometry.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { KillerTCell, killerBuild } from "../src/killer-cell.ts";
import {
  CELL,
  KILLER,
  LAST,
  ROOM,
  ROW,
  STEPS,
  drawKiller,
  dyingAt,
  dyingLoops,
  killerAt,
  killerOutline,
  pressedTo,
} from "../src/killer-draw.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const through = (from: number, to: number, per: number): number[] =>
  Array.from(
    { length: Math.round((to - from) * per) + 1 },
    (_, i) => from + i / per,
  );

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "d", use: "KillerTCell", props, place: [{ center: [0, 0] }] },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const els = (kill: number) => drawKiller(killerBuild({ kill })).els;
const keys = (kill: number) => drawnKeys(els(kill));
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The middles of the round dots one part draws, from its first mark. */
function dotsOf(kill: number, part: string): Vec[] {
  const found = els(kill).find((e) => e.key === part) as
    | { readonly children: readonly { readonly d: Path }[] }
    | undefined;
  return (found?.children[0]?.d ?? []).map(({ pts }): Vec => {
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    return [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ];
  });
}

void suite("a killer T cell", () => {
  void test("is at rest on whole numbers, and says what each is", () => {
    assert.equal(STEPS.length, LAST + 1);
    for (let k = 0; k <= LAST; k++) {
      const [a, b] = [Math.max(0, k - 0.01), Math.min(LAST, k + 0.01)];
      assert.ok(far(killerAt(a), killerAt(b)) < 0.004, `the T cell at ${k}`);
      const [x, y] = [dyingAt(a), dyingAt(b)];
      assert.ok(Math.abs(x.r - y.r) < 0.004, `the infected cell at ${k}`);
    }
  });

  void test("holds only infected cells, and lets go of the one it kills", () => {
    assert.deepEqual(pressedTo(0), [0, 0]);
    assert.deepEqual(pressedTo(1), [1, 0]);
    assert.deepEqual(pressedTo(3), [1, 0]);
    assert.deepEqual(pressedTo(4), [0, 0]);
    assert.deepEqual(pressedTo(5), [0, 1]);
    // It is whole, and the same size, to the end.
    const wide = (k: number): number => {
      const xs = killerOutline(k).map((p) => p[0]);
      return Math.max(...xs) - Math.min(...xs);
    };
    assert.ok(Math.abs(wide(0) - 2 * KILLER) < 0.02);
    assert.ok(Math.abs(wide(4) - wide(0)) < 1e-9);
    assert.ok(Math.abs(KILLER / CELL - 8.5 / 15) < 1e-9);
  });

  void test("never overlaps a cell, at any moment", () => {
    for (const t of through(0, LAST, 40)) {
      const mine = killerOutline(t);
      const { middle, bodies } = dyingLoops(t);
      for (const loop of [middle, ...bodies]) {
        assert.ok(
          mine.every((p) => !inside(loop, p)),
          `kill ${t}`,
        );
      }
      for (const c of [ROW[0]!, ROW[2]!]) {
        // Pressed to it, the cell's side is flat, 0.7 from its middle.
        assert.ok(
          mine.every((p) => far(p, c) > 0.8 || p[1] - c[1] > 0.85),
          `kill ${t}`,
        );
      }
    }
  });

  void test("the infected cell never bursts: what it holds stays within a membrane", () => {
    for (const t of through(0, LAST, 40)) {
      const { middle, bodies } = dyingLoops(t);
      const all = [middle, ...bodies];
      for (const p of dotsOf(t, "chromatin")) {
        const [held] = all.filter((l) => inside(l, p));
        assert.ok(held !== undefined, `kill ${t}: chromatin out of the cell`);
        assert.ok(
          distanceTo(held, p) > 0.06,
          `kill ${t}: chromatin at its edge`,
        );
      }
    }
    assert.equal(dyingLoops(3).bodies.length, 0);
    assert.equal(dyingLoops(4).bodies.length, 7);
    assert.ok(keys(3).has("infectedCell") && !keys(3).has("apoptoticBodies"));
    assert.ok(!keys(4).has("infectedCell") && keys(4).has("apoptoticBodies"));
  });

  void test("the cell shrinks before it breaks, and its pores are mended by then", () => {
    let r = Infinity;
    for (const t of through(0, LAST, 40)) {
      const now = dyingAt(t).r;
      assert.ok(now <= r, `kill ${t}`);
      r = now;
    }
    assert.ok(dyingAt(3).r < 0.8 * dyingAt(1).r);
    assert.ok(keys(2).has("perforin") && !keys(1).has("perforin"));
    assert.ok(!keys(3).has("perforin"));
  });

  void test("granzymes come out of the T cell's granules and into the infected one", () => {
    assert.equal(dotsOf(1, "granzymes").length, 0);
    const there = dotsOf(2, "granzymes");
    const { middle } = dyingLoops(2);
    const within = there.filter((p) => inside(middle, p)).length;
    assert.ok(within >= 9 && within < there.length, `${within} of them`);
    // Once there, none has come back out, and none is in any other cell.
    const later = dotsOf(3, "granzymes");
    assert.equal(later.length, within);
    const cell = dyingLoops(3).middle;
    assert.ok(later.every((p) => inside(cell, p)));
    // Three granules open; the rest are kept for the next cell.
    assert.equal(dotsOf(1, "granules").length, 8);
    assert.equal(dotsOf(2, "granules").length, 5);
    assert.equal(dotsOf(5, "granules").length, 5);
  });

  void test("nothing jumps, and every moment draws in one frame", () => {
    for (const t of through(0, LAST, 10)) {
      const f = draw({ kill: t });
      assert.equal(errors(f), "", `kill ${t}`);
      // Flat: nothing filled has a line of its own round it.
      for (const m of f.marks) {
        assert.ok(
          (m.fill?.[3] ?? 0) === 0 ||
            (m.stroke?.[3] ?? 0) === 0 ||
            m.width === 0,
          m.key,
        );
      }
      for (const part of ["chromatin", "granules", "granzymes"]) {
        for (const [x, y] of dotsOf(t, part)) {
          assert.ok(x > ROOM[0] && x < ROOM[2] && y > ROOM[1] && y < ROOM[3]);
        }
      }
    }
    const step = 1 / 200;
    for (const t of through(0, LAST - step, 200)) {
      assert.ok(far(killerAt(t), killerAt(t + step)) < 0.04, `kill ${t}`);
      const [a, b] = [dyingAt(t), dyingAt(t + step)];
      assert.ok(far(a.center, b.center) + Math.abs(a.r - b.r) < 0.02);
    }
  });

  void test("refuses what it can't show, in words", () => {
    assert.match(errors(draw({ kill: 6 })), /from 0 to 5, not 6/);
    const absent = KillerTCell.absent!(KillerTCell.props.parse({}), {
      part: () => undefined,
    } as never) as Record<string, string>;
    assert.match(absent["blebs"]!, /"kill" 3/);
    assert.match(absent["perforin"]!, /"kill" 2/);
  });
});
