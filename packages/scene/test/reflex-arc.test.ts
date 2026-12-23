/**
 * How a reflex arc works (reflex-arc.ts): the signal's way round from the
 * skin to the cord and back to the biceps, the arm bent before the
 * brain is told, and the cord cut across in its measured proportions.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, labelsAstray, refusalsAstray } from "./drawn.ts";
import { COLORED } from "../src/cell-types.ts";
import { markBox } from "../src/mark.ts";
import type { Mark } from "../src/mark.ts";
import { SKIN } from "../src/person.ts";
import {
  ARM_SKIN,
  GANGLION,
  INTER,
  LAST,
  MOTOR,
  PLATE_TOP,
  REFLEX_ARC_BOUNDS,
  SENSORY,
  SIGNAL,
  UP_TRACT,
  armAt,
  bendAt,
  forkOf,
  grayLoop,
  inCord,
  jointsAt,
  musclesAt,
  reachedAt,
} from "../src/reflex-arc.ts";

const within = (f: ReturnType<typeof draw>, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));
const boxOf = (marks: readonly Mark[]) =>
  marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
type Pt = readonly [number, number];
const inside = (q: Pt, loop: readonly Pt[]): boolean => {
  let hit = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i]!;
    const [xj, yj] = loop[j]!;
    if (
      yi > q[1] !== yj > q[1] &&
      q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi
    ) {
      hit = !hit;
    }
  }
  return hit;
};
const toSegment = (q: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
};
const toLoop = (q: Pt, loop: readonly Pt[]): number =>
  Math.min(
    ...loop.map((a, i) => toSegment(q, a, loop[(i + 1) % loop.length]!)),
  );
const angle = (a: Pt, b: Pt): number =>
  (Math.acos(
    Math.max(
      -1,
      Math.min(
        1,
        (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b)),
      ),
    ),
  ) *
    180) /
  Math.PI;
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => {
  const side = (p: Pt, q: Pt, r: Pt) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

void suite(
  "how a reflex arc works: a hand pulled back from something hot by the spinal cord before the pain is felt",
  () => {
    void test("draws at every quarter count within its bounds", () => {
      for (const course of counts(LAST, 4)) {
        const f = draw("ReflexArc", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= REFLEX_ARC_BOUNDS[0] - 1e-6 &&
              b.x1 <= REFLEX_ARC_BOUNDS[2] + 1e-6 &&
              b.y0 >= REFLEX_ARC_BOUNDS[1] - 1e-6 &&
              b.y1 <= REFLEX_ARC_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("ReflexArc", course), []);
      }
    });

    void test("a count outside its course is refused by name", () => {
      assert.deepEqual(refusalsAstray("ReflexArc", LAST), []);
    });

    void test("the signal goes the way round in order: in to the cord, across it, out to the biceps, and the arm bends only once it is there", () => {
      for (const c of counts(LAST, 8)) {
        const r = reachedAt(c);
        // Each stretch starts only once the one before has arrived.
        assert.ok(r.inter === 0 || r.sensory === 1, `${c}`);
        assert.ok(r.motor === 0 || r.inter === 1, `${c}`);
        assert.ok(bendAt(c) === 0 || r.motor === 1, `${c}`);
      }
      assert.deepEqual(reachedAt(2), {
        felt: 1,
        sensory: 1,
        inter: 0,
        motor: 0,
        rise: 0,
        up: 0,
      });
      assert.equal(bendAt(4), 0);
      assert.equal(bendAt(5), 1);
    });

    void test("the brain is told by the longer way, after the hand has begun to move", () => {
      // The way up starts once the signal has crossed the cord, and ends last.
      assert.equal(reachedAt(2).up, 0);
      assert.ok(
        counts(LAST, 8).every(
          (c) => reachedAt(c).up === 0 || reachedAt(c).rise === 1,
        ),
      );
      for (const c of counts(LAST, 8)) {
        if (reachedAt(c).up === 1) {
          assert.ok(bendAt(c) === 1 && c === LAST, `${c}`);
        }
      }
      const moving = counts(LAST, 8).find((c) => bendAt(c) > 0)!;
      assert.ok(reachedAt(moving).up < 1);
      const lit = (c: number) =>
        within(draw("ReflexArc", { course: c }), "brain").some((m) =>
          m.key.endsWith("/glow"),
        );
      assert.equal(lit(5), false);
      assert.equal(lit(6), true);
    });

    void test("the fingertip is on the hot plate at rest and clear of it once the arm has bent; the plate stays put", () => {
      const rest = jointsAt(0);
      const bent = jointsAt(1);
      assert.ok(Math.abs(rest.t[1] - 0.12 - PLATE_TOP) < 1e-9);
      assert.ok(bent.t[1] - PLATE_TOP > 2);
      const plate = (c: number) =>
        boxOf(within(draw("ReflexArc", { course: c }), "hot"));
      assert.deepEqual(plate(0), plate(LAST));
      // The upper arm stays where it was: only the elbow bends.
      assert.deepEqual(rest.e, bent.e);
    });

    void test("the biceps shortens and thickens as the elbow bends, as elbow_muscles' does, and the triceps is drawn out and thins", () => {
      const length = (m: { from: readonly number[]; to: readonly number[] }) =>
        dist(m.from, m.to);
      const rest = musclesAt(0);
      const bent = musclesAt(1);
      assert.ok(length(bent.biceps) < length(rest.biceps));
      assert.ok(bent.biceps.half > rest.biceps.half);
      // 45% thicker for 22% shorter, in elbow_muscles: as length to the power 1.5.
      const k =
        Math.log(bent.biceps.half / rest.biceps.half) /
        Math.log(length(rest.biceps) / length(bent.biceps));
      assert.ok(Math.abs(k - 1.5) < 1e-9);
      assert.ok(length(bent.triceps) > length(rest.triceps));
      assert.ok(bent.triceps.half < rest.triceps.half);
    });

    void test("both muscles stay under the skin at every count, and the skin swells over the biceps as it thickens", () => {
      const front = (c: number) => {
        const j = jointsAt(bendAt(c));
        const d = [j.e[0] - j.s[0], j.e[1] - j.s[1]];
        const n = [
          -d[1]! / Math.hypot(d[0]!, d[1]!),
          d[0]! / Math.hypot(d[0]!, d[1]!),
        ];
        return Math.max(
          ...armAt(c).tubes[0]!.map(
            (p) => (p[0] - j.s[0]) * n[0]! + (p[1] - j.s[1]) * n[1]!,
          ),
        );
      };
      for (const c of counts(LAST, 4)) {
        const { tubes, biceps, triceps } = armAt(c);
        for (const q of [...biceps, ...triceps]) {
          // Inside a stretch of the arm, and clear of its line.
          const deepest = Math.max(
            ...tubes.map((t) => (inside(q, t) ? toLoop(q, t) : -1)),
          );
          assert.ok(deepest > 0.035, `${c}: ${q.join(", ")} ${deepest}`);
        }
      }
      assert.ok(front(LAST) > front(0) + 0.05, `${front(0)} ${front(LAST)}`);
    });

    void test("the nerve divides smoothly into its two roots, the dorsal one unbroken through its swelling", () => {
      const { out, dorsal, ventral } = forkOf();
      for (const drawn of [dorsal, ventral]) {
        // The nerve's own way into where it divides, then the root.
        const root: Pt[] = [
          [drawn[0]![0] - out[0] * 0.05, drawn[0]![1] - out[1] * 0.05],
          ...drawn,
        ];
        for (let i = 2; i < root.length; i++) {
          const a: Pt = [
            root[i - 1]![0] - root[i - 2]![0],
            root[i - 1]![1] - root[i - 2]![1],
          ];
          const b: Pt = [
            root[i]![0] - root[i - 1]![0],
            root[i]![1] - root[i - 1]![1],
          ];
          // No corner: each turn is round, its radius more than the root is wide.
          const turn = (angle(a, b) * Math.PI) / 180;
          const radius = Math.min(Math.hypot(...a), Math.hypot(...b)) / turn;
          assert.ok(turn < 1e-9 || radius > 0.26, `${i}: ${radius}`);
        }
      }
      assert.ok(dorsal.some((p) => dist(p, GANGLION) < 1e-9));
    });

    void test("the fiber to the brain crosses in front of the canal and turns up the cord in the white matter at the front and side of the other half, clear of its gray", () => {
      // The sensory root comes in on the left; the way up is on the right.
      const [u, v] = UP_TRACT;
      assert.ok(u > 0 && v < 0 && u * u + v * v < 0.9);
      const at = inCord(UP_TRACT);
      const gray = grayLoop();
      assert.ok(
        !inside(at, gray) && toLoop(at, gray) > 0.25,
        `${toLoop(at, gray)}`,
      );
      const f = draw("ReflexArc", {});
      assert.ok(within(f, "toward").length > 0);
      assert.ok(within(f, "way").length > 0);
      for (const name of ["cerebrum", "cerebellum", "stem"]) {
        assert.ok(
          within(f, "brain").some((m) => m.key.endsWith(`/${name}`)),
          name,
        );
      }
    });

    void test("labels' lines don't cross, and the heat's words go once the hand has moved", () => {
      for (const c of counts(LAST, 4)) {
        const f = draw("ReflexArc", { course: c });
        const seg = (key: string): [Pt, Pt] | undefined => {
          const m = f.marks.find((x) => x.key.endsWith(`/${key}`));
          if (m === undefined) {
            return undefined;
          }
          const b = markBox(m);
          return [
            [b.x0, b.y0],
            [b.x1, b.y1],
          ];
        };
        const a = seg("interLeader");
        const b = seg("motorLeader");
        if (a !== undefined && b !== undefined) {
          assert.ok(!crosses(a[0], a[1], b[0], b[1]), `${c}`);
        }
        const skinWords = f.marks.some((m) => m.key.includes("/skinWords/"));
        if (bendAt(c) >= 0.3) {
          assert.equal(skinWords, false, `${c}`);
        }
      }
      assert.ok(
        draw("ReflexArc", { course: 3 }).marks.some((m) =>
          m.key.includes("/skinWords/"),
        ),
      );
    });

    void test("the cord is cut across wider than deep, 13.3 to 7.4 as at its fifth cervical segment, with the sensory root in at the back and the motor root out at the front", () => {
      const f = draw("ReflexArc", {});
      const white = boxOf(f.marks.filter((m) => m.key.endsWith("/cord/white")));
      const ratio = (white.x1 - white.x0) / (white.y1 - white.y0);
      assert.ok(Math.abs(ratio - 13.3 / 7.4) < 0.02, `${ratio}`);
      const cx = (white.x0 + white.x1) / 2;
      const cy = (white.y0 + white.y1) / 2;
      const a = (white.x1 - white.x0) / 2;
      const b = (white.y1 - white.y0) / 2;
      // The swelling, with the sensory cell's body, is outside the cord, at its back.
      const swelling = boxOf(
        f.marks.filter((m) => m.key.endsWith("/roots/ganglion")),
      );
      const gx = ((swelling.x0 + swelling.x1) / 2 - cx) / a;
      const gy = ((swelling.y0 + swelling.y1) / 2 - cy) / b;
      assert.ok(gx * gx + gy * gy > 1.2, `${gx} ${gy}`);
      assert.ok(gy > 0);
      assert.ok(within(f, "cellBody").every((m) => markBox(m).y0 > cy));
      const roots = (key: string) =>
        boxOf(f.marks.filter((m) => m.key.endsWith(`/roots/${key}`)));
      assert.ok(roots("dorsalRoot").y1 > cy + b * 0.8);
      assert.ok(roots("ventralRoot").y0 < cy - b * 0.8);
    });

    void test("the nerve cells are in Cell's neuron's colors, each its own, and the arm in the library's skin", () => {
      const neuron = COLORED.neuron;
      assert.equal(SENSORY, neuron.membrane);
      assert.equal(INTER, neuron.neurotransmitter);
      assert.equal(MOTOR, neuron.receptors);
      assert.equal(SIGNAL, neuron.signal);
      assert.equal(new Set([SENSORY, INTER, MOTOR, SIGNAL]).size, 4);
      assert.equal(ARM_SKIN, SKIN.medium);
      // The way to the brain is told apart by its dashes.
      const up = draw("ReflexArc", {}).marks.find((m) =>
        m.key.endsWith("/up/fiber"),
      );
      assert.ok(up !== undefined && (up.dash?.length ?? 0) > 0);
    });
  },
);
