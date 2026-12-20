/**
 * Acid reflux, seen on the gullet's foot and the stomach (motion.ts), six
 * counts of it: 0, at rest, the stomach's acid in it and the ring of
 * muscle at its door, the lower esophageal sphincter, shut; 1, the ring
 * has opened when it should be shut, and acid has risen up the gullet;
 * 2, the acid is back down and the ring shut again; 3, an antacid has
 * neutralized the acid where it lies; 4, the antacid is used up, and the
 * stomach has made more acid; 5, a proton pump inhibitor has stopped most
 * of what the stomach makes; 6, the ring opens again, and what rises
 * holds little acid.
 *
 * The gullet keeps its course; only its foot, the ring, opens. Every dot
 * is the same amount of the stomach's juice (notebooks/anatomy.md).
 */

import type { FigureFlow, FigureMotion, Flowing } from "../src/figure.ts";
import { FINE } from "../src/figure.ts";
import { encode } from "./anatomy.ts";
import { door, toEdge } from "./midline.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  bendable,
  dist,
  ease,
  loopsOf,
  pieceOf,
  sub,
  unit,
  warpBy,
  within,
} from "./motion.ts";

export const COUNTS = 6;
/** Moments to a count, for the walls and for the dots. */
const FRAMES = 12;

// What notebooks/anatomy.md judges, in millimeters, within its sources.
/** A dot. */
const R = 2.6;
/** How many dots of acid the stomach holds, and how many rise. */
const POOL = 44;
const RISE = 12;
/** Of the acid, one dot in this many is left under a proton pump inhibitor. */
const LEFT_UNDER_PPI = 5;
/** How much wider the ring is open than shut, and how far above it the gullet widens with it. */
const WIDE = 1.45;
const ABOVE = 14;
/** How far above the ring's foot the acid reaches, from the lowest to the highest: a pH probe 5 centimeters above the ring tells reflux. */
const REACH = [16, 80] as const;
/** How far up the gullet the way runs from the ring's foot, and how far into the stomach it starts. */
const UP = 90;
const INTO = 14;
/** How far apart the handles are. */
const STEP = 4;

/** Where a dot is along the way when it lies in the stomach, and when it is gone. */
const HERE = 0;
const GONE = -21;

/** How open the ring is: from the start of the first count to the middle of the second, and again in the last. */
const open = (t: number) =>
  ease(t, 0.05, 0.4) * (1 - ease(t, 1.5, 1.95)) + ease(t, 5.05, 5.4);

export function acidReflux(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  const layers = {
    esophagus: still.draw({ parts: ["esophagus"] }),
    les: still.draw({ parts: ["les"] }),
    stomach: still.draw({ parts: ["stomach"] }),
  };
  const outline = (key: keyof typeof layers) =>
    loopsOf(layers[key], key, "d").reduce((a, b) =>
      b.length > a.length ? b : a,
    );
  const [gullet, ring, stomach] = [
    outline("esophagus"),
    outline("les"),
    outline("stomach"),
  ];
  const ys = ring.map(([, y]) => y);
  const [ringTop, ringFoot] = [Math.min(...ys), Math.max(...ys)];
  const gate = door(ring, stomach);

  // The gullet and its ring run down the body, so their width is
  // across, at every height.
  const across = (y: number): readonly [number, number] | undefined => {
    const xs = [gullet, ring].flatMap((loop) =>
      loop.flatMap(([ax, ay], i) => {
        const [bx, by] = loop[(i + 1) % loop.length]!;
        return ay > y === by > y
          ? []
          : [ax + ((bx - ax) * (y - ay)) / (by - ay)];
      }),
    );
    return xs.length < 2 ? undefined : [Math.min(...xs), Math.max(...xs)];
  };
  /** Rows across the gullet, from this high down to the ring's foot. */
  const rowsFrom = (top: number) => {
    const n = Math.round((ringFoot - top) / (STEP * mm));
    return Array.from({ length: n + 1 }, (_, i) => {
      const y = top + ((ringFoot - 2 * mm - top) * i) / n;
      return { y, edges: across(y) };
    }).filter(
      (r): r is { y: number; edges: readonly [number, number] } =>
        r.edges !== undefined,
    );
  };
  const rows = rowsFrom(ringFoot - UP * mm);

  // ----- The walls: the ring, and the gullet just above it, widen.

  const reach = (y: number) =>
    y >= ringTop ? 1 : 1 - ease(ringTop - y, 0, ABOVE * mm);
  const share = (y: number, t: number) => 1 + (WIDE - 1) * open(t) * reach(y);
  // Handles all the way up to where the frame cuts it, as a swallow's
  // are, so that the gullet above the ring is held where it is.
  const gulletTop = Math.min(...gullet.map(([, y]) => y)) + 1;
  const handles = rowsFrom(gulletTop).flatMap(
    ({ y, edges: [a, b] }): Handle[] => {
      const middle = (a + b) / 2;
      return [a, b].map((x) => ({
        at: [x, y],
        to: (t) => {
          const by = share(y, t);
          return by === 1 ? [x, y] : [middle + (x - middle) * by, y];
        },
      }));
    },
  );

  // ----- The acid's way: from inside the stomach, through the ring, up
  // the gullet, as wide as each is open.

  const climb = [...rows].reverse();
  const foot = climb[0]!;
  const footMiddle: Pt = [(foot.edges[0] + foot.edges[1]) / 2, foot.y];
  const start = add(gate, unit(sub(gate, footMiddle)), INTO * mm);
  const halfFoot = (foot.edges[1] - foot.edges[0]) / 2;
  const way = [
    { at: start, half: halfFoot, y: ringFoot },
    { at: gate, half: halfFoot, y: ringFoot },
    ...climb.map(({ y, edges: [a, b] }) => ({
      at: [(a + b) / 2, y] as Pt,
      half: (b - a) / 2,
      y,
    })),
  ];
  const files = way.map(({ at, half, y }, i): [Pt, Pt] => {
    const on = unit(
      sub(
        way[Math.min(way.length - 1, i + 1)]!.at,
        way[Math.max(0, i - 1)]!.at,
      ),
    );
    const normal: Pt = [-on[1], on[0]];
    // Within the wall opened, as far as a dot keeps from it.
    const room = Math.max(0, half * (1 + (WIDE - 1) * reach(y)) - (R + 1) * mm);
    return [add(at, normal, -room), add(at, normal, room)];
  });
  /** How far along the way the gate is: a dot comes to it straight from where it lies. */
  const from = dist(start, gate);
  /** How far along the way a point of the gullet this high above the ring's foot is. */
  const along = (height: number) => {
    let s = 0;
    for (let i = 1; i < way.length; i++) {
      const step = dist(way[i]!.at, way[i - 1]!.at);
      const [was, now] = [ringFoot - way[i - 1]!.y, ringFoot - way[i]!.y];
      if (now >= height && now > was) {
        return s + (step * (height - was)) / (now - was);
      }
      s += step;
    }
    return s;
  };

  // ----- The acid where it lies: the stomach's lowest, side by side.

  const xs = stomach.map(([x]) => x);
  const sy = stomach.map(([, y]) => y);
  const spots: Pt[] = [];
  const gap = 2.3 * R * mm;
  for (let y = Math.max(...sy); y > Math.min(...sy); y -= gap) {
    const shift = Math.round(y / gap) % 2 === 0 ? 0 : gap / 2;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += gap) {
      const p: Pt = [x + shift, y];
      if (within([stomach], p) && toEdge(p, stomach) > (R + 3) * mm) {
        spots.push(p);
      }
    }
  }
  spots.sort((a, b) => b[1] - a[1]);
  const pool = spots.slice(0, POOL);
  if (pool.length < POOL) {
    throw new Error(`the stomach has room for ${pool.length} of ${POOL}`);
  }
  // The ones nearest the ring rise; under a PPI one in five is left, and
  // of those the two nearest rise.
  const byGate = [...pool.keys()].sort(
    (a, b) => dist(pool[a]!, gate) - dist(pool[b]!, gate),
  );
  const risers = byGate.slice(0, RISE);
  const kept = new Set(byGate.filter((_, k) => k % LEFT_UNDER_PPI === 0));
  const again = byGate.filter((i) => kept.has(i)).slice(0, 2);

  /** Where the k-th to rise stops: two files, from the highest down. */
  const height = (k: number) =>
    along(
      (REACH[1] -
        ((REACH[1] - REACH[0]) * Math.floor(k / 2)) / (RISE / 2 - 1)) *
        mm,
    );
  const stops = (at: (t: number) => readonly [number, number]) =>
    encode(
      Array.from({ length: COUNTS * FRAMES + 1 }, (_, f) => {
        const [d, lane] = at(f / FRAMES);
        return [Math.round(d), Math.round(lane * 100)];
      }),
    );
  /** Going, from here to gone, or coming, from gone to here, between two moments. */
  const fade = (t: number, a: number, b: number, going: boolean) =>
    going
      ? HERE + (GONE - HERE) * ease(t, a, b)
      : GONE + (HERE - GONE) * ease(t, a, b);
  const seated = (p: Pt): Pt => [Math.round(p[0]), Math.round(p[1])];

  const acid = pool.map((seat, i): Flowing => {
    const k = risers.indexOf(i);
    const second = again.indexOf(i);
    return {
      seat: seated(seat),
      way: stops((t) => {
        if (t <= 2) {
          if (k < 0) {
            return [HERE, 0.5];
          }
          // The highest go first, and come down last.
          const goes = 0.3 + 0.03 * k;
          const back = 1.05 + 0.03 * (RISE - 1 - k);
          return [
            HERE +
              (height(k) - HERE) *
                ease(t, goes, goes + 0.5) *
                (1 - ease(t, back, back + 0.4)),
            k % 2 === 0 ? 0.3 : 0.7,
          ];
        }
        if (t <= 3) {
          return [fade(t, 2.15, 2.6, true), 0.5];
        }
        if (t <= 4) {
          return [fade(t, 3.3, 3.9, false), 0.5];
        }
        if (!kept.has(i)) {
          return [fade(t, 4.15, 4.85, true), 0.5];
        }
        if (t <= 5 || second < 0) {
          return [HERE, 0.5];
        }
        return [
          HERE +
            (height(2 * second) - HERE) * ease(t, 5.4 + 0.08 * second, 5.95),
          second === 0 ? 0.3 : 0.7,
        ];
      }),
    };
  });
  const antacid = pool.map((seat): Flowing => ({
    seat: seated(seat),
    way: stops((t) => [
      t <= 3 ? fade(t, 2.15, 2.6, false) : fade(t, 3.3, 3.9, true),
      0.5,
    ]),
  }));

  const fine = (pts: readonly Pt[]) =>
    encode(pts.map(([x, y]) => [x * FINE, y * FINE]));
  const round = Array.from({ length: 16 }, (_, k): Pt => [
    R * mm * Math.cos((Math.PI * k) / 8),
    R * mm * Math.sin((Math.PI * k) / 8),
  ]);
  const flow = (key: string, each: readonly Flowing[]): FigureFlow => ({
    key,
    system: key,
    d: fine(round),
    sides: [fine(files.map((w) => w[0])), fine(files.map((w) => w[1]))],
    from,
    goes: 1,
    each,
  });
  // Behind the gullet, whole; the stomach before it, as at rest.
  const keys = fig.parts.map((p) => p.key);
  const behind = ["skeleton"].filter((k) => keys.includes(k));
  const moving = ["esophagus", "les"];
  const before = keys.filter((k) => !behind.includes(k) && !moving.includes(k));
  const origin: Pt = [0, 0];
  return {
    prop: "reflux",
    to: COUNTS,
    parts: [
      ...behind.map((key) => ({
        key,
        pieces: [pieceOf(still.draw({ parts: [key] }), key, 1)],
      })),
      {
        key: "esophagus",
        pieces: [
          bendable(pieceOf(layers.esophagus, "esophagus", 0), STEP * mm),
        ],
      },
      {
        key: "les",
        pieces: [bendable(pieceOf(layers.les, "les", 0), 2 * mm)],
      },
      ...before.map((key) => ({ key })),
    ],
    warps: [
      warpBy(handles, COUNTS, COUNTS * FRAMES + 1),
      warpBy([{ at: origin, to: () => origin }], COUNTS, 2),
    ],
    flows: [flow("acid", acid), flow("antacid", antacid)],
  };
}
