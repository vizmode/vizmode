/**
 * An eye focusing, and a pupil in the light and in the dark (motion.ts).
 *
 * Focusing near, the ciliary muscle tightens, and its ring closes in on
 * the lens. The fibers that hang the lens in it go slack, and only then
 * does the lens, pulled flat by them till now, round up by its own spring.
 * Two counts: 0, far; 1, the muscle tight and the fibers slack, the lens
 * not yet changed; 2, near, the lens round.
 *
 * The eye's wall stays, the lens changes shape by a warp of its own, and
 * what lies between follows both. A fiber keeps its length, and sags by
 * what the gap it crosses has lost.
 */

import type { FigureMotion } from "../src/figure.ts";
import { decodeLoop } from "../src/figure.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  apart,
  bendable,
  denser,
  dist,
  ease,
  endsOfStrip,
  loopsOf,
  mid,
  pieceOf,
  piecesWhere,
  sub,
  unit,
  warpBy,
  within,
} from "./motion.ts";

// What notebooks/anatomy.md has a source for, in millimeters and diopters.
/** How near it focuses: an eighth of a meter. */
const NEAR = 8;
/** How much thicker the lens is for each diopter. */
const THICKER = 0.064;
/** How much narrower the ciliary muscle's ring is, across, for each. */
const RING = 0.085;
// Judged.
/** How much of the lens's thickening is its front coming forward. */
const FRONT = 0.8;
/** How far forward the muscle goes for each millimeter it goes in. */
const FORWARD = 0.6;

/** How wide a pupil is in the dark, across: a source has 4 to 8. */
const WIDE = 7;
/** How far apart the points of an outline that bends lie, in pixels. */
const BENDS = 8;
/** And of a fiber, which bends on itself. */
const FIBER_BENDS = 2.5;
/** How far from what moves is away from it, in pixels. */
const AWAY = 40;

const TO = 2;
const KEYS = 17;

const TIMES = {
  muscle: (t: number) => ease(t, 0, 1),
  lens: (t: number) => ease(t, 1, 2),
} as const;

/** How far the place `p` on the lens has gone: thicker, and by as much narrower as keeps its volume. */
function lensOf(loop: readonly Pt[], mm: number) {
  const xs = loop.map(([x]) => x);
  const ys = loop.map(([, y]) => y);
  const [front, back] = [Math.min(...xs), Math.max(...xs)];
  const [top, low] = [Math.min(...ys), Math.max(...ys)];
  const middle = (top + low) / 2;
  // The equator: where it is tallest.
  const widest = loop.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
  const thick = back - front;
  const more = THICKER * NEAR * mm;
  return (p: Pt, t: number): Pt => {
    const by = more * TIMES.lens(t);
    const tall = Math.sqrt(thick / (thick + by));
    const ahead = (by * FRONT) / (widest - front);
    const behind = (by * (1 - FRONT)) / (back - widest);
    const x = p[0] - widest;
    return [
      widest + x * (1 + (x < 0 ? ahead : behind)),
      middle + (p[1] - middle) * tall,
    ];
  };
}

/** The nearest way from a point to some others. */
const nearest = (p: Pt, to: readonly Pt[]) =>
  to.reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));

/** A loop's area. */
const areaOf = (loop: readonly Pt[]) =>
  Math.abs(
    loop.reduce((sum, [x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]!;
      return sum + (x * v - u * y) / 2;
    }, 0),
  );

/** `n` points round a loop, evenly by its length. */
const round = (loop: readonly Pt[], n: number) => {
  const fine = denser(loop, 2);
  return Array.from(
    { length: n },
    (_, i) => fine[Math.floor((i * fine.length) / n)]!,
  );
};

/** The eye's wall, which holds the muscle and goes nowhere. */
const WALL = [
  "sclera",
  "limbus",
  "cornea",
  "conjunctiva",
  "trabecular_meshwork",
  "schlemms_canal",
  "choroid",
  "retina",
];

/** What is drawn in order, the wall first: the fibers lie over all but the lens. */
const ORDER = [
  ...WALL,
  "vitreous",
  "aqueous_humor",
  "iris",
  "ciliary_body",
  "zonule",
  "lens",
];

/** How far a fiber `long` sags between ends `gap` apart, in a parabola. */
function sagOf(long: number, gap: number): number {
  const STEPS = 24;
  const lengthAt = (sag: number) => {
    const at = (f: number): Pt => [gap * f, 4 * sag * f * (1 - f)];
    let sum = 0;
    for (let i = 0; i < STEPS; i++) {
      sum += dist(at(i / STEPS), at((i + 1) / STEPS));
    }
    return sum;
  };
  let [low, high] = [0, long];
  for (let i = 0; i < 30; i++) {
    const sag = (low + high) / 2;
    [low, high] = lengthAt(sag) < long ? [sag, high] : [low, sag];
  }
  return low;
}

/** An eye, cut through its middle, focusing from far to near. */
export function eyeFocus(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  // Without the fibers, what lies behind them is there for them to uncover.
  const whole = still.draw({
    parts: fig.parts.map((p) => p.key).filter((k) => k !== "zonule"),
  });
  // And the iris without the lens, whose edge draws in from before it.
  const open = still.draw({
    parts: fig.parts
      .map((p) => p.key)
      .filter((k) => k !== "zonule" && k !== "lens"),
  });
  const cut = (key: string) => loopsOf(whole, key, "section");
  const lens = cut("lens").reduce((a, b) => (b.length > a.length ? b : a));
  const goes = lensOf(lens, mm);
  const ys = lens.map(([, y]) => y);
  const axis = (Math.min(...ys) + Math.max(...ys)) / 2;

  // The muscle's ring: held where it lies on the white of the eye, and
  // farther in the farther it stands off it.
  const white = cut("sclera").flatMap((l) => denser(l, 4));
  const bodies = cut("ciliary_body").flatMap((l) => denser(l, 4));
  const off = (p: Pt) => dist(p, nearest(p, white));
  const deepest = Math.max(...bodies.map(off));
  const muscle = (p: Pt, t: number): Pt => {
    const inward =
      ((RING * NEAR) / 2) *
      mm *
      TIMES.muscle(t) *
      Math.min(1, off(p) / (0.6 * deepest));
    return [p[0] - FORWARD * inward, p[1] + (p[1] < axis ? inward : -inward)];
  };
  const fixed = (at: Pt): Handle => ({ at, to: () => at });
  const rounds = round(lens, 40).map((at): Handle => ({
    at,
    to: (t) => goes(at, t),
  }));
  const { width, height } = fig;
  const frame = denser(
    [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ],
    90,
  );
  // The jelly goes on past the frame, which cuts it: where it does it is
  // held, and its edge along the frame stays one straight line.
  const onFrame = ([x, y]: Pt) =>
    x <= 1 || y <= 1 || x >= width - 1 || y >= height - 1;
  const cutOff = cut("vitreous").flat().filter(onFrame);
  const eye = warpBy(
    apart(
      [
        ...cutOff.map(fixed),
        ...rounds,
        ...cut("ciliary_body")
          .flatMap((l) => round(l, 14))
          .map((at): Handle => ({ at, to: (t) => muscle(at, t) })),
        ...WALL.flatMap(cut)
          .flatMap((l) => round(l, 14))
          .map(fixed),
        ...frame.map(fixed),
      ],
      16,
    ),
    TO,
    KEYS,
  );

  // The fibers at the cut, as they are seen at rest. Each lies along the
  // muscle as far as its inner edge, and from there hangs free to the lens.
  const inner = (upper: boolean) => {
    const of = bodies.map(([, y]) => y).filter((y) => y < axis === upper);
    return upper ? Math.max(...of) : Math.min(...of);
  };
  const strands = fig.parts
    .find((p) => p.key === "zonule")!
    .d.map((enc) => {
      const loop = decodeLoop(enc) as Pt[];
      const ends = endsOfStrip(loop);
      const [to, top] =
        dist(ends[0], nearest(ends[0], lens)) <
        dist(ends[1], nearest(ends[1], lens))
          ? ends
          : [ends[1], ends[0]];
      const edge = inner(to[1] < axis);
      const leaves = Math.max(
        0,
        Math.min(0.8, (edge - top[1]) / (to[1] - top[1])),
      );
      const from = mid(top, to, leaves);
      const long = dist(from, to);
      const wide = areaOf(loop) / dist(top, to) / 2;
      const across = (a: Pt, b: Pt): Pt => {
        const w = unit(sub(b, a));
        // Slack, it falls back from the iris, toward the jelly behind.
        return w[1] > 0 ? [w[1], -w[0]] : [-w[1], w[0]];
      };
      const side = across(top, to);
      const along = [
        ...(leaves > 0.1 ? [0, leaves / 2] : []).map((f) => ({ f, free: 0 })),
        ...[0, 1, 2, 3, 4, 5, 6, 7, 8]
          .map((i) => i / 8)
          .map((free) => ({
            f: leaves + (1 - leaves) * free,
            free,
          })),
      ];
      const held = along.flatMap(({ f, free }) =>
        [-wide, wide].map((o): Handle => {
          const at = mid(top, to, f);
          return {
            at: add(at, side, o),
            to: (t) => {
              if (f < leaves) {
                return add(muscle(at, t), side, o);
              }
              const [a, b] = [muscle(from, t), goes(to, t)];
              const bow = sagOf(long, dist(a, b));
              // Its sides lie square to the curve it hangs in.
              const way = unit(sub(b, a));
              const down = across(a, b);
              const slope = (bow * 4 * (1 - 2 * free)) / dist(a, b);
              const square = unit(add(down, way, -slope));
              const hangs = add(
                mid(a, b, free),
                down,
                bow * 4 * free * (1 - free),
              );
              return add(hangs, square, o);
            },
          };
        }),
      );
      const piece = piecesWhere(
        fig,
        "zonule",
        (l) =>
          within([loop], mid(l[0]!, l[Math.floor(l.length / 2)]!)) ||
          l.every((p) => dist(p, nearest(p, loop)) < 1),
      );
      return { piece: { ...piece, d: [enc] }, warp: warpBy(held, TO, KEYS) };
    });
  return {
    prop: "focus",
    to: TO,
    parts: ORDER.map((key) => {
      if (key === "sclera") {
        // Whole, for the rest to uncover. A corner of it the frame cuts off
        // is drawn as it is at rest, away from what moves.
        const far = still.draw({ parts: [key] });
        const goers = [...bodies, ...loopsOf(fig, "zonule", "d").flat()];
        const corner = piecesWhere(
          fig,
          key,
          (l) =>
            l.some(onFrame) &&
            l.every((p) => dist(p, nearest(p, goers)) > AWAY),
        );
        return { key, pieces: [pieceOf(far, key, 2), { ...corner, warp: 2 }] };
      }
      if (WALL.includes(key)) {
        return { key };
      }
      if (key === "zonule") {
        return {
          key,
          pieces: strands.map(({ piece }, i) =>
            bendable({ ...piece, warp: i + 3 }, FIBER_BENDS),
          ),
        };
      }
      const warp = key === "lens" ? 1 : 0;
      return {
        key,
        pieces: [
          bendable(
            pieceOf(key === "iris" ? open : whole, key, warp),
            BENDS,
            onFrame,
          ),
        ],
      };
    }),
    warps: [
      eye,
      warpBy(rounds, TO, KEYS),
      warpBy([fixed([0, 0])], TO, 2),
      ...strands.map((s) => s.warp),
    ],
  };
}

/**
 * A pupil, from the front: 0 in bright light, 1 in the dark. The iris is
 * held at its rim, and its inner edge opens evenly all round.
 */
export function pupilOpens(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  const hole = loopsOf(still.draw({ parts: ["pupil"] }), "pupil", "d")[0]!;
  const at: Pt = [
    (Math.min(...hole.map(([x]) => x)) + Math.max(...hole.map(([x]) => x))) / 2,
    (Math.min(...hole.map(([, y]) => y)) +
      Math.max(...hole.map(([, y]) => y))) /
      2,
  ];
  const small = hole.reduce((s, p) => s + dist(p, at), 0) / hole.length;
  const wide = (WIDE / 2) * mm;
  const whole = still.draw({ parts: fig.parts.map((p) => p.key) });
  const iris = loopsOf(whole, "iris", "d").reduce((a, b) =>
    areaOf(b) > areaOf(a) ? b : a,
  );
  const rim = round(iris, 48).map((p): Handle => ({ at: p, to: () => p }));
  const inner = round(hole, 32).map((p): Handle => ({
    at: p,
    to: (t) => add(at, sub(p, at), 1 + (wide / small - 1) * t),
  }));
  const warp = warpBy([...rim, ...inner], 1, 9);
  // Seen past the iris there is a thread of the white behind it, where its
  // edge was: it goes, for the pupil is drawn whole under the iris.
  const past = (loop: readonly Pt[]) =>
    loop.every((p) => dist(p, at) < 1.2 * small);
  return {
    prop: "pupil",
    to: 1,
    parts: [...fig.parts]
      .toSorted((a, b) => Number(a.key === "iris") - Number(b.key === "iris"))
      .map(({ key }) => {
        const { warp: _, ...piece } =
          key === "sclera"
            ? { warp: 0, ...piecesWhere(whole, key, (l) => !past(l)) }
            : pieceOf(whole, key, 0);
        if (key === "limbus") {
          return { key };
        }
        return {
          key,
          pieces: [
            bendable({ ...piece, warp: key === "sclera" ? 1 : 0 }, BENDS),
          ],
        };
      }),
    warps: [warp, warpBy(rim.slice(0, 1), 1, 2)],
  };
}
