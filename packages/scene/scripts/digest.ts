/**
 * What the stomach does with a meal, and the duodenum after it, seen on
 * both (motion.ts), seven counts of it: 0, at rest; 1, a meal is in; 2,
 * 3 and 4, a wave each, which pushes one spoonful through and throws the
 * rest back; 5 and 6, rings of the duodenum shove what came through on
 * and back again; 7, a wave behind it has pushed it to the duodenum's
 * end. It takes up where a swallow (swallow.ts) ends.
 *
 * Every dot is the same amount of food, three milliliters, as much as
 * one wave lets through (notebooks/anatomy.md).
 */

import type { FigureMotion } from "../src/figure.ts";
import { FINE } from "../src/figure.ts";
import { encode } from "./anatomy.ts";
import type { Loop } from "./midline.ts";
import { door, evenly, lengths, middle, smoothed } from "./midline.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  bendable,
  dist,
  ease,
  loopsOf,
  mid,
  pieceOf,
  sub,
  unit,
  warpBy,
} from "./motion.ts";

const COUNTS = 7;
/** Moments to a count, for the walls and for the dots. */
const FRAMES = 12;

/** A meal of 240 milliliters, a cupful, in dots of 3. */
export const MEAL = 80;
/** The counts by whose end a wave has gone down the stomach. */
const WAVES = [2, 3, 4] as const;

// What notebooks/anatomy.md judges, in millimeters, within its sources.
/** A dot, smaller than the 18 a ball of 3 milliliters is, so that they can lie side by side. */
const R = 3;
/** How much of the stomach's width a wave takes, where it starts and by the pylorus. */
const SHUT = { first: 0.18, last: 0.58 } as const;
/** How far from its middle a wave of the stomach's ends, and a ring of the duodenum's, and how much of the duodenum's width it takes. */
const HALF = 30;
const RING = { half: 13, shut: 0.72 } as const;
/** From one ring of the duodenum to the next. */
const RINGS = 42;
/** How far a wave pushes the food before it is let by, and how far before the wave it is crowded. */
const PUSH = 24;
const BEFORE = 30;

const bump = (d: number, half: number) =>
  Math.abs(d) >= half ? 0 : Math.cos((Math.PI * d) / (2 * half)) ** 2;

/** Where a ray from a point first meets an outline. */
function wallAt(p: Pt, way: Pt, loop: Loop): number {
  let best = Infinity;
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    const e = sub(b, a);
    const det = way[0] * e[1] - way[1] * e[0];
    if (Math.abs(det) < 1e-9) {
      return;
    }
    const q = sub(a, p);
    const t = (q[0] * e[1] - q[1] * e[0]) / det;
    const u = (q[0] * way[1] - q[1] * way[0]) / det;
    if (t > 0 && u >= 0 && u <= 1) {
      best = Math.min(best, t);
    }
  });
  return best;
}

interface Tube {
  /** Down its middle, evenly apart. */
  readonly course: readonly Pt[];
  readonly arc: readonly number[];
  /** Its two walls beside each point of the course. */
  readonly walls: readonly (readonly [Pt, Pt])[];
}

function tubeOf(loop: Loop, from: Pt, to: Pt, step: number): Tube {
  const way = middle(loop, from, to);
  const course = evenly(smoothed(evenly(way, 8), 60), step);
  const arc = lengths(course);
  const walls = course.map((p, i): [Pt, Pt] => {
    const on = unit(
      sub(
        course[Math.min(course.length - 1, i + 2)]!,
        course[Math.max(0, i - 2)]!,
      ),
    );
    const n: Pt = [-on[1], on[0]];
    return [
      add(p, n, wallAt(p, n, loop)),
      add(p, n, -wallAt(p, [-n[0], -n[1]], loop)),
    ];
  });
  return { course, arc, walls };
}

export function stomachDigest(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  const layers = {
    esophagus: still.draw({ parts: ["esophagus"] }),
    stomach: still.draw({ parts: ["stomach"] }),
    duodenum: still.draw({ parts: ["duodenum"] }),
  };
  const outline = (key: keyof typeof layers) =>
    loopsOf(layers[key], key, "d").reduce((a, b) =>
      b.length > a.length ? b : a,
    );
  const [gullet, stomach, duodenum] = [
    outline("esophagus"),
    outline("stomach"),
    outline("duodenum"),
  ];
  const mouth = door(gullet, stomach);
  // The pylorus: where the stomach is nearest the duodenum's first end.
  const xs = stomach.map((p) => p[0]);
  const ys = stomach.map((p) => p[1]);
  const top: Pt = stomach[ys.indexOf(Math.min(...ys))]!;
  const left: Pt = stomach[xs.indexOf(Math.min(...xs))]!;
  const pylorus = add(left, [1, 0], 14 * mm);
  const dEnd = duodenum.reduce(
    (a, b) => (b[0] > a[0] && b[1] > left[1] ? b : a),
    left,
  );
  const body = tubeOf(stomach, add(top, [0, 1], 20 * mm), pylorus, 4 * mm);
  const small = tubeOf(
    duodenum,
    pylorus,
    add(dEnd, [-1, -0.6], 9 * mm),
    4 * mm,
  );

  // ----- How the walls move

  /** Where a wave of the stomach's is, and how strong, at a count. */
  const whole = body.arc.at(-1)!;
  const START = whole * 0.36;
  const END = whole - 8 * mm;
  const TRAVELS = 0.72;
  const wave = (t: number): { at: number; shut: number } | undefined => {
    const n = WAVES.find((w) => t > w - 1 && t <= w);
    if (n === undefined) {
      return undefined;
    }
    const u = t - (n - 1);
    const on = Math.min(1, u / TRAVELS);
    return {
      at: START + (END - START) * on,
      shut:
        (SHUT.first + (SHUT.last - SHUT.first) * on) *
        ease(u, 0, 0.12) *
        (1 - ease(u, TRAVELS, 0.97)),
    };
  };
  const bodyShare = (s: number, t: number): number => {
    const w = wave(t);
    return w === undefined ? 0 : w.shut * bump((s - w.at) / mm, HALF);
  };
  /** The rings of the duodenum: one set, then the set between, then a wave. */
  const long = small.arc.at(-1)!;
  const FIRST = 34 * mm;
  const ringAt = (k: number, between: boolean) =>
    FIRST + (k + (between ? 0.5 : 0)) * RINGS * mm;
  const last = (t: number) => -20 * mm + (long + 2 * mm) * ease(t, 6.05, 6.95);
  const smallShare = (s: number, t: number): number => {
    const set = (between: boolean, shut: number) =>
      shut === 0
        ? 0
        : Math.max(
            ...[0, 1, 2, 3, 4].map((k) =>
              ringAt(k, between) > long - 20 * mm
                ? 0
                : RING.shut *
                  shut *
                  bump((s - ringAt(k, between)) / mm, RING.half),
            ),
          );
    return Math.max(
      set(false, ease(t, 4.15, 4.8) * (1 - ease(t, 5.1, 5.7))),
      set(true, ease(t, 5.25, 5.85) * (1 - ease(t, 6, 6.3))),
      t <= 6
        ? 0
        : RING.shut *
            ease(t, 6.1, 6.3) *
            (1 - ease(t, 6.9, 7)) *
            bump((s - last(t)) / mm, RING.half * 1.3),
    );
  };
  const tubeHandles = (
    tube: Tube,
    share: (s: number, t: number) => number,
    every: number,
  ): Handle[] =>
    tube.walls.flatMap(([a, b], i): Handle[] =>
      i % every !== 0
        ? []
        : [a, b].map((p) => ({
            at: p,
            to: (t) => mid(p, tube.course[i]!, share(tube.arc[i]!, t)),
          })),
    );
  const held = (pts: readonly Pt[]): Handle[] =>
    pts.map((p) => ({ at: p, to: () => p }));
  // The top of the stomach, over where the course starts, holds still.
  const dome = stomach.filter(
    (p) => p[1] < body.course[0]![1] && dist(p, mouth) > 6 * mm,
  );
  const thin = (pts: readonly Pt[], by: number): Pt[] =>
    pts.reduce<Pt[]>(
      (kept, p) => (kept.every((q) => dist(p, q) > by) ? [...kept, p] : kept),
      [],
    );
  const bodyHandles = thinned(
    [
      ...tubeHandles(body, bodyShare, 2),
      ...held([...thin(dome, 20 * mm), mouth]),
      ...held(small.course.filter((_, i) => i % 5 === 3)),
    ],
    4 * mm,
  );
  const smallHandles = thinned(
    [...tubeHandles(small, smallShare, 1), ...held([pylorus])],
    3 * mm,
  );

  // ----- The food

  /** The course of the two together, with the files the dots keep within. */
  const course = [...body.course.slice(0, -2), ...small.course.slice(3)];
  const walls = [...body.walls.slice(0, -2), ...small.walls.slice(3)];
  const from = 4;
  const on = course.slice(from);
  const inWall = walls.slice(from).map(
    (pair, i): [Pt, Pt] =>
      pair.map((p) => {
        const c = on[i]!;
        const room = dist(p, c) - (R + 3) * mm;
        return add(c, unit(sub(p, c)), Math.max(0, room));
      }) as unknown as [Pt, Pt],
  );
  // How far along is measured midway between the files, as it is drawn.
  const arc = lengths(inWall.map(([a, b]) => mid(a, b)));
  const joint = body.course.length - 2 - from;
  const gate = arc[joint]!;
  /** How far along the dots' way is beside a place on a tube's own. */
  const beside = (tube: Tube, s: number): number => {
    const step = tube.arc[1]!;
    const i = tube === body ? s / step - from : s / step - 3 + joint;
    const at = Math.min(arc.length - 1.001, Math.max(0, i));
    const k = Math.floor(at);
    return arc[k]! + (arc[k + 1]! - arc[k]!) * (at - k);
  };
  const pointAt = (s: number, lane: number): Pt => {
    const j = Math.max(
      1,
      arc.findIndex((v) => v >= s),
    );
    const t = (s - arc[j - 1]!) / (arc[j]! - arc[j - 1]!);
    return mid(
      mid(inWall[j - 1]![0], inWall[j]![0], t),
      mid(inWall[j - 1]![1], inWall[j]![1], t),
      lane,
    );
  };
  // Where they lie between waves: from the pylorus up, side by side.
  const homes: { s: number; lane: number; at: Pt }[] = [];
  for (let s = gate - 12 * mm; s > 12 * mm; s -= 2 * mm) {
    const wide = dist(pointAt(s, 0), pointAt(s, 1));
    const n = Math.max(1, Math.round(wide / (1 * mm)));
    for (let k = 0; k <= n; k++) {
      const at = pointAt(s, k / n);
      if (homes.every((h) => dist(h.at, at) >= 2.12 * R * mm)) {
        homes.push({ s, lane: k / n, at });
      }
    }
  }
  homes.sort((a, b) => b.at[1] - a.at[1]);
  const lying = homes.slice(0, MEAL);
  if (lying.length < MEAL) {
    throw new Error(`the stomach has room for ${lying.length} of ${MEAL}`);
  }
  lying.sort((a, b) => b.s - a.s);
  /** Up here nothing lies: what comes in goes straight to below it. */
  const least = Math.floor(lying.at(-1)!.s) - 1;

  /** Which home each is at after each wave: one gone, the rest mixed. */
  const seats: (number | undefined)[][] = [lying.map((_, i) => i)];
  const gone: number[] = [];
  for (const _ of WAVES) {
    const was = seats.at(-1)!;
    const first = was.reduce<number>(
      (a, h, i) => (h !== undefined && h < (was[a] ?? Infinity) ? i : a),
      was.findIndex((h) => h !== undefined),
    );
    gone.push(first);
    // Whoever is left moves up one, and trades places with one near.
    const now = was.map((h, i) =>
      h === undefined || i === first ? undefined : h,
    );
    const holders = now
      .map((h, i) => ({ h, i }))
      .filter((x): x is { h: number; i: number } => x.h !== undefined)
      .sort((a, b) => a.h - b.h);
    const next = [...now];
    const free = holders.map(({ h }) => h);
    for (let k = 0; k < holders.length; k++) {
      const trade = k ^ 5;
      const home = trade < holders.length ? free[trade]! : free[k]!;
      next[holders[k]!.i] = home;
    }
    seats.push(next);
  }

  const waveOn = (t: number) => beside(body, wave(t)!.at);
  /**
   * Where what the n-th wave let through is in the duodenum, by a count:
   * each wave's moves the ones before it on, to where the rings will
   * close, and the rings shove each between them and back.
   */
  const spot = (n: number, t: number): number => {
    const place = (k: number) => beside(small, ringAt(k, false));
    const come = WAVES.filter((w) => w > WAVES[n]!).reduce(
      (k, w) => k + ease(t, w - 0.6, w - 0.05),
      0,
    );
    const k = Math.floor(come);
    const base = place(k) + (place(k + 1) - place(k)) * (come - k);
    const shoved =
      (beside(small, ringAt(k, true)) - place(k)) *
      (ease(t, 4.15, 4.8) - ease(t, 5.2, 5.85));
    if (t <= 6) {
      return base + shoved;
    }
    const gap = 2.4 * R * mm;
    const pushed = beside(small, last(t)) + 12 * mm + (2 - n) * gap;
    return Math.min(
      arc.at(-1)! - (R + 1) * mm - n * gap,
      Math.max(base, pushed),
    );
  };
  const each = lying.map((home, i) => {
    const starts = 0.03 + (0.6 * i) / MEAL;
    const way: [number, number][] = [];
    for (let f = 0; f <= COUNTS * FRAMES; f++) {
      const t = f / FRAMES;
      let s = home.s;
      let lane = home.lane;
      if (t < 1) {
        const u = (t - starts) / 0.34;
        s = u < 0 ? -21 : -21 + (home.s + 21) * ease(u, 0, 1);
        lane = 0.5 + (home.lane - 0.5) * ease(u, 0.2, 1);
      } else {
        const n = WAVES.findIndex((w) => t <= w);
        const k = n < 0 ? WAVES.length : n;
        const left = gone.indexOf(i);
        if (left >= 0 && left < k) {
          s = spot(left, t);
          lane = 0.5;
        } else {
          const here = lying[seats[k]![i]!]!;
          s = here.s;
          lane = here.lane;
          if (n >= 0 && t > WAVES[n]! - 1) {
            const u = t - (WAVES[n]! - 1);
            const at = waveOn(t);
            // How far the wave has gone past where it lay.
            const ahead = at - here.s;
            if (left === n) {
              const through = ease(u, 0.4, 0.95);
              s = here.s + (spot(left, t) - here.s) * through;
              lane = here.lane + (0.5 - here.lane) * ease(u, 0.2, 0.5);
            } else {
              const there = lying[seats[k + 1]![i]!]!;
              // What lies from just behind the wave to just before it is
              // crowded before it, in its order; behind that, let by.
              const before = Math.min(
                BEFORE * mm,
                Math.max(0, gate - 7 * mm - at),
              );
              const behind = (PUSH * before) / BEFORE;
              const pushed =
                (1 - ease(u, TRAVELS, 0.97)) *
                (ahead <= -before
                  ? 0
                  : ahead <= behind
                    ? (behind * (ahead + before)) / (before + behind)
                    : behind * (1 - ease(ahead, behind, behind + 34 * mm)));
              const back = Math.max(
                ease(ahead, PUSH * mm, (PUSH + 34) * mm),
                ease(u, TRAVELS, 0.97),
              );
              s = Math.min(
                gate - 7 * mm,
                here.s + (there.s - here.s) * back + pushed,
              );
              lane = here.lane + (there.lane - here.lane) * back;
              // Through the middle of the ring as it goes by.
              lane = mid(
                [lane, 0],
                [0.5, 0],
                0.5 *
                  bump(ahead / mm - PUSH - 10, PUSH) *
                  (1 - ease(u, TRAVELS, 0.97)),
              )[0];
            }
          }
        }
      }
      way.push([Math.round(s), Math.round(lane * 100)]);
    }
    return {
      seat: [Math.round(mouth[0]), Math.round(mouth[1])] as Pt,
      way: encode(way),
    };
  });

  const fine = (pts: readonly Pt[]) =>
    encode(pts.map(([x, y]) => [x * FINE, y * FINE]));
  const round = Array.from({ length: 16 }, (_, k): Pt => [
    R * mm * Math.cos((Math.PI * k) / 8),
    R * mm * Math.sin((Math.PI * k) / 8),
  ]);
  return {
    prop: "digest",
    to: COUNTS,
    parts: [
      { key: "esophagus", pieces: [pieceOf(layers.esophagus, "esophagus", 2)] },
      {
        key: "duodenum",
        pieces: [bendable(pieceOf(layers.duodenum, "duodenum", 1), 4 * mm)],
      },
      {
        key: "stomach",
        pieces: [bendable(pieceOf(layers.stomach, "stomach", 0), 6 * mm)],
      },
    ],
    warps: [
      warpBy(bodyHandles, COUNTS, COUNTS * FRAMES + 1),
      warpBy(smallHandles, COUNTS, COUNTS * FRAMES + 1),
      warpBy(held([[0, 0]]), COUNTS, 2),
    ],
    flows: [
      {
        key: "food",
        system: "food",
        d: fine(round),
        sides: [fine(inWall.map((w) => w[0])), fine(inWall.map((w) => w[1]))],
        from: least,
        goes: 1,
        warp: 0,
        each,
      },
    ],
  };
}

/** Handles with none nearer another than this, the first of them kept. */
function thinned(handles: readonly Handle[], by: number): Handle[] {
  return handles.reduce<Handle[]>(
    (kept, h) =>
      kept.every((k) => dist(k.at, h.at) > by) ? [...kept, h] : kept,
    [],
  );
}
