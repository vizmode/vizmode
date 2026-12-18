/**
 * A swallow, seen on the gullet (motion.ts), four counts of it: 0, at
 * rest; 1, a mouthful has come in at the top; 2, it is halfway; 3, it is
 * at the stomach's door; 4, it is in the stomach, and the gullet at rest
 * again. A figure with the mouthful as a part shows it go, from where it
 * waits above the gullet.
 *
 * The gullet is a tube that keeps its course. Where the food is it is
 * wide, and close behind the food a ring of its muscle is tight, which
 * pushes the food on.
 */

import type { FigureMotion } from "../src/figure.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  bendable,
  ease,
  loopsOf,
  mid,
  pieceOf,
  sub,
  unit,
  warpBy,
} from "./motion.ts";

// What notebooks/anatomy.md judges, within what its sources allow.
/** How wide the gullet is round a mouthful, in millimeters: two centimeters of food, and its wall. */
const FULL = 28;
/** How narrow the ring behind it is, of its width at rest. */
const TIGHT = 0.42;
/** How far from its middle the wide stretch ends, in millimeters, and the tight one, and how far apart the two middles are. */
const WIDE_HALF = 24;
const TIGHT_HALF = 22;
const BEHIND = 34;
/** How far apart the handles are, in millimeters. */
const STEP = 8;

const SWALLOW = 4;
const KEYS = 65;

/** A bump 1 high at 0 and gone by `half` on either side. */
const bump = (d: number, half: number) =>
  Math.abs(d) >= half ? 0 : Math.cos((Math.PI * d) / (2 * half)) ** 2;

/** The gullet's motion. What is before it and behind it stays as it is. */
export function gulletSwallow(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  const key = "esophagus";
  const gullet = still.draw({ parts: [key] });
  const loop = loopsOf(gullet, key, "d").reduce((a, b) =>
    b.length > a.length ? b : a,
  );
  const ys = loop.map(([, y]) => y);
  const [top, foot] = [Math.min(...ys), Math.max(...ys)];
  // It runs down the body, so its width is across, at every height.
  const across = (y: number): readonly [number, number] => {
    const xs = loop.flatMap(([ax, ay], i) => {
      const [bx, by] = loop[(i + 1) % loop.length]!;
      return ay > y === by > y ? [] : [ax + ((bx - ax) * (y - ay)) / (by - ay)];
    });
    return [Math.min(...xs), Math.max(...xs)];
  };
  const n = Math.round((foot - top) / (STEP * mm));
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const y = Math.min(
      foot - 1,
      Math.max(top + 1, top + ((foot - top) * i) / n),
    );
    return { y, edges: across(y) };
  });
  const widths = rows
    .slice(2, -3)
    .map(({ edges: [a, b] }) => b - a)
    .sort((a, b) => a - b);
  const wide = (FULL * mm) / widths[Math.floor(widths.length / 2)]!;

  /** Where the food's middle is, and how much of it has come in. */
  const first = top + WIDE_HALF * mm;
  const door = foot - 12 * mm;
  const at = (t: number) => first + ((door - first) * (t - 1)) / 2;
  const share = (y: number, t: number) => {
    const food = at(Math.max(1, t));
    const there = ease(t, 0.2, 1) * (1 - ease(t, 3.4, 4));
    // It is the stomach's where the two join, and keeps its width there.
    const free = 1 - ease(y, foot - 14 * mm, foot);
    return (
      1 +
      there *
        free *
        ((wide - 1) * bump((y - food) / mm, WIDE_HALF) -
          (1 - TIGHT) * bump((y - food) / mm + BEHIND, TIGHT_HALF))
    );
  };
  const handles = rows.flatMap(({ y, edges: [a, b] }): Handle[] => {
    const middle: Pt = mid([a, y], [b, y]);
    return [a, b].map((x) => ({
      at: [x, y],
      to: (t) =>
        t === SWALLOW ? [x, y] : [middle[0] + (x - middle[0]) * share(y, t), y],
    }));
  });

  // The middle of the food, as it waits, down the gullet, and on into
  // the stomach, which hides it.
  const keys = fig.parts.map((p) => p.key);
  const foods = keys.includes("food") ? ["food"] : [];
  const carried = (): Handle[] => {
    const points = loopsOf(still.draw({ parts: ["food"] }), "food", "d").flat();
    const span = (k: 0 | 1) => {
      const on = points.map((p) => p[k]);
      return [Math.min(...on), Math.max(...on)] as const;
    };
    const [[x0, x1], [y0, y1]] = [span(0), span(1)];
    const waits: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
    const middleAt = (y: number): Pt => {
      const in_ = Math.min(foot - 1, Math.max(top + 1, y));
      const [a, b] = across(in_);
      return [(a + b) / 2, y];
    };
    const inside: Pt = add(middleAt(foot), [45 * mm, 45 * mm]);
    const where = (t: number): Pt =>
      t <= 1
        ? mid(waits, middleAt(first), ease(t, 0, 1))
        : t <= 3
          ? middleAt(at(t))
          : mid(middleAt(door), inside, ease(t, 3, 4));
    return [
      [0, 0],
      [0, y0 - waits[1]],
    ].map(([dx, dy]): Handle => {
      const d: Pt = [dx!, dy!];
      return {
        at: add(waits, d),
        to: (t) => {
          // It turns as the gullet does.
          const [a, b] = [where(Math.max(0, t - 0.1)), where(t + 0.1)];
          const way = t <= 0 || t >= SWALLOW ? ([0, 1] as Pt) : unit(sub(b, a));
          const long = dy!;
          return add(where(t), way, long);
        },
      };
    });
  };
  // Behind it, whole, as it shows where the gullet narrows; before it,
  // as at rest.
  const behind = ["skeleton", "diaphragm"].filter((k) => keys.includes(k));
  const before = keys.filter(
    (k) => k !== key && k !== "food" && !behind.includes(k),
  );
  const origin: Pt = [0, 0];
  return {
    prop: "swallow",
    to: SWALLOW,
    parts: [
      ...behind.map((k) => ({
        key: k,
        pieces: [pieceOf(still.draw({ parts: [k] }), k, 1)],
      })),
      { key, pieces: [bendable(pieceOf(gullet, key, 0), STEP * mm)] },
      ...foods.map((k) => ({
        key: k,
        pieces: [pieceOf(still.draw({ parts: [k] }), k, 2)],
      })),
      ...before.map((k) => ({ key: k })),
    ],
    warps: [
      warpBy(handles, SWALLOW, KEYS),
      warpBy([{ at: origin, to: () => origin }], SWALLOW, 2),
      ...foods.map(() => warpBy(carried(), SWALLOW, KEYS)),
    ],
  };
}
