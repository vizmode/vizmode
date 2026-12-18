/**
 * How a kidney makes urine, seen on one nephron (motion.ts), six counts
 * of it: 0, at rest; 1, a day's water is filtered, and fills the start
 * of the tubule; 2, it is past the proximal tubule; 3, at the bottom of
 * the loop; 4, up out of the loop; 5, in the collecting duct; 6, what is
 * left is at the duct's foot, and is urine.
 *
 * Every dot of water is the same amount of it, a liter and a half, and
 * every one of salt a twentieth of the salt, so what is taken back is
 * counted: each dot stays beside the wall it went out through. The tube
 * is the figure's own: its course is found down the middle of its
 * outlines, part after part.
 */

import type { FigureFlow, FigureMotion } from "../src/figure.ts";
import { FINE } from "../src/figure.ts";
import { encode } from "./anatomy.ts";
import type { Pt, Still } from "./motion.ts";
import { add, dist, loopsOf, mid, sub, unit } from "./motion.ts";

const COUNTS = 6;

/**
 * Where a day's water is taken back, in dots of 1.5 liters: of 120, two
 * thirds in the proximal tubule, 15 in 100 in the limb going down, 8 in
 * 100 before the collecting duct, and all but the last in the duct
 * (notebooks/anatomy.md has the source of each).
 */
export const WATER = { in: 120, taken: [80, 18, 0, 10, 11] } as const;
/** And of the salt, in twentieths: none of it leaves the limb going down, and no water the limb going up. */
export const SALT = { in: 20, taken: [13, 0, 5, 1, 1] } as const;

/** How big a dot is, in the figure's pixels, and how far one is from the next along the tube, in a wide part and in a thin. */
const R = 6;
const NEXT = { wide: 6.6, thin: 12.4 } as const;
/** How far from the middle the two files of dots go, where the tube is wide. */
const FILE = 6.6;
/** How many places to come in there are in the corpuscle. */
const SEATS = 31;
/** How far from the wall the dots taken back stay, and how near one another. */
const OUT = 9.5;
const ROOM = 13.4;

type Loop = readonly Pt[];

const inside = (p: Pt, loop: Loop): boolean => {
  let within = false;
  loop.forEach(([ax, ay], i) => {
    const [bx, by] = loop[(i + 1) % loop.length]!;
    if (ay > p[1] !== by > p[1]) {
      within = p[0] < ax + ((bx - ax) * (p[1] - ay)) / (by - ay) !== within;
    }
  });
  return within;
};

const toEdge = (p: Pt, loop: Loop): number =>
  Math.min(
    ...loop.map((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      const d = sub(b, a);
      const size = d[0] ** 2 + d[1] ** 2;
      const t =
        size === 0 ? 0 : ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / size;
      return dist(p, add(a, d, Math.min(1, Math.max(0, t))));
    }),
  );

/** The middles of where two outlines meet: their nearest points. */
const door = (a: Loop, b: Loop): Pt => {
  const near = a.map((p) => ({ p, d: toEdge(p, b) })).sort((p, q) => p.d - q.d);
  const least = near[0]!.d;
  const at = near.filter(({ d }) => d < least + 3).map(({ p }) => p);
  return [
    at.reduce((s, p) => s + p[0], 0) / at.length,
    at.reduce((s, p) => s + p[1], 0) / at.length,
  ];
};

const apart = (a: Loop, b: Loop): number =>
  Math.min(...a.map((p) => toEdge(p, b)));

/** The way down the middle of one outline, from a point of it to another. */
function middle(loop: Loop, from: Pt, to: Pt): Pt[] {
  const STEP = 3;
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs) - STEP, Math.min(...ys) - STEP];
  const w = Math.ceil((Math.max(...xs) - x0) / STEP) + 2;
  const h = Math.ceil((Math.max(...ys) - y0) / STEP) + 2;
  const at = (k: number): Pt => [
    x0 + (k % w) * STEP,
    y0 + Math.floor(k / w) * STEP,
  ];
  const deep = Float64Array.from({ length: w * h }, (_, k) =>
    inside(at(k), loop) ? toEdge(at(k), loop) : 0,
  );
  const nearest = (p: Pt): number => {
    let best = -1;
    for (let k = 0; k < w * h; k++) {
      if (deep[k]! > 0 && (best < 0 || dist(at(k), p) < dist(at(best), p))) {
        best = k;
      }
    }
    return best;
  };
  // The shortest way, each step longer the nearer it is to a wall.
  const [a, b] = [nearest(from), nearest(to)];
  const far = new Float64Array(w * h).fill(Infinity);
  const back = new Int32Array(w * h).fill(-1);
  const open = new Set([a]);
  far[a] = 0;
  while (open.size > 0) {
    let k = -1;
    for (const o of open) {
      if (k < 0 || far[o]! < far[k]!) {
        k = o;
      }
    }
    open.delete(k);
    if (k === b) {
      break;
    }
    for (const dy of [-1, 0, 1]) {
      for (const dx of [-1, 0, 1]) {
        const j = k + dy * w + dx;
        if (j === k || !(deep[j]! > 0)) {
          continue;
        }
        const on = far[k]! + Math.hypot(dx, dy) * (1 + (14 / deep[j]!) ** 3);
        if (on < far[j]!) {
          far[j] = on;
          back[j] = k;
          open.add(j);
        }
      }
    }
  }
  const way: Pt[] = [];
  for (let k = b; k >= 0; k = back[k]!) {
    way.unshift(at(k));
  }
  return way;
}

const lengths = (pts: readonly Pt[]): number[] => {
  let s = 0;
  return pts.map((p, i) => (s += i === 0 ? 0 : dist(p, pts[i - 1]!)));
};

/** The same way with its points `by` apart. */
function evenly(pts: readonly Pt[], by: number): Pt[] {
  const s = lengths(pts);
  const n = Math.round(s.at(-1)! / by);
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = (s.at(-1)! * i) / n;
    const j = Math.max(
      1,
      s.findIndex((v) => v >= d - 1e-9),
    );
    return mid(pts[j - 1]!, pts[j]!, (d - s[j - 1]!) / (s[j]! - s[j - 1]!));
  });
}

const smoothed = (pts: readonly Pt[], times: number): Pt[] => {
  let out = [...pts];
  for (let k = 0; k < times; k++) {
    out = out.map((p, i) =>
      i === 0 || i === out.length - 1
        ? p
        : mid(p, mid(out[i - 1]!, out[i + 1]!), 0.5),
    );
  }
  return out;
};

/** A number from 0 to 1 for each whole one, spread evenly. */
const spread = (n: number): number => (n * 0.6180339887498949) % 1;

export function nephronUrine({ fig }: Still): FigureMotion {
  const part = (key: string): Loop[] => loopsOf(fig, key, "d");
  const everything = fig.parts.flatMap((p) => part(p.key));
  const area = (l: Loop) =>
    Math.abs(
      l.reduce((s, [x, y], i) => {
        const [u, v] = l[(i + 1) % l.length]!;
        return s + x * v - u * y;
      }, 0) / 2,
    );

  // The nephron whose loop is long, from its corpuscle on: in each part
  // what is nearest the piece before.
  const ball = part("renal_corpuscle").reduce((a, b) =>
    area(b) > area(a) ? b : a,
  );
  const chain: { readonly key: string; readonly loop: Loop }[] = [];
  for (const [key, times] of [
    ["proximal_tubule", 3],
    ["descending_thin_limb", 1],
    ["ascending_thin_limb", 1],
    ["thick_ascending_limb", 1],
    ["distal_convoluted_tubule", 1],
    ["connecting_tubule", 1],
    ["collecting_duct", 3],
  ] as const) {
    for (let k = 0; k < times; k++) {
      const before = chain.at(-1)?.loop ?? ball;
      const next = part(key)
        .filter((l) => !chain.some((c) => c.loop.join() === l.join()))
        .sort((a, b) => apart(a, before) - apart(b, before))[0]!;
      chain.push({ key, loop: next });
    }
  }
  const middleOf = (l: Loop): Pt => [
    (Math.min(...l.map((p) => p[0])) + Math.max(...l.map((p) => p[0]))) / 2,
    (Math.min(...l.map((p) => p[1])) + Math.max(...l.map((p) => p[1]))) / 2,
  ];
  const heart = middleOf(ball);
  const foot = chain.at(-1)!.loop;
  const trunk = middleOf(chain.at(-2)!.loop)[0];
  const end: Pt = [trunk, Math.max(...foot.map((p) => p[1])) - 34];
  const doors = [
    ...chain.map(({ loop }, i) => door(loop, chain[i - 1]?.loop ?? ball)),
    end,
  ];
  const ways = chain.map(({ loop }, i) =>
    middle(loop, doors[i]!, doors[i + 1]!),
  );
  const rough = [heart, ...ways.flatMap((w) => w.slice(2, -2)), end];
  const STEP = 8;
  const course = smoothed(evenly(smoothed(evenly(rough, 4), 24), STEP), 2);
  const arc = lengths(course);
  const whole = arc.at(-1)!;
  /** How far along the course is nearest a point. */
  const where = (p: Pt): number => {
    let best = 0;
    course.forEach((q, i) => {
      if (dist(q, p) < dist(course[best]!, p)) {
        best = i;
      }
    });
    return arc[best]!;
  };
  const along = (s: number): { at: Pt; way: Pt } => {
    const u = Math.min(
      course.length - 1.0001,
      Math.max(0, s / (whole / (course.length - 1))),
    );
    const i = Math.floor(u);
    const [a, b] = [course[i]!, course[i + 1]!];
    return { at: mid(a, b, u - i), way: unit(sub(b, a)) };
  };
  const starts = (key: string, k = 0) =>
    where(doors[chain.findIndex((c) => c.key === key) + k]!);
  const exit = where(doors[0]!);
  const proximal = starts("descending_thin_limb");
  const bottom = starts("ascending_thin_limb");
  const thick = starts("thick_ascending_limb");
  const distal = starts("distal_convoluted_tubule");
  const duct = starts("collecting_duct");
  /** Where each stretch that takes back starts and ends, by the count it is done by, 2 to 6. */
  const takes = [
    [exit + 30, proximal - 40],
    [proximal + 20, bottom - 40],
    [thick + 20, distal - 60],
    [distal + 10, duct - 10],
    [duct + 110, whole - 60],
  ] as const;
  /** Where the first of what is in the tube has come to, by each count. */
  const front = [
    0,
    0,
    proximal - 14,
    bottom + 4,
    distal - 10,
    duct + 150,
    whole,
  ];

  /** The way of one of two files of dots side by side, where there is room. */
  const fileOf = (side: 1 | -1): string => {
    const tubes = chain.map((c) => c.loop);
    const room = course.map((p) =>
      Math.min(
        FILE,
        Math.max(
          0,
          Math.max(...tubes.map((l) => (inside(p, l) ? toEdge(p, l) : 0))) -
            R -
            1,
        ),
      ),
    );
    const even = room.map((_, i) => {
      const near = room.slice(Math.max(0, i - 3), i + 4);
      return near.reduce((a, b) => a + b, 0) / near.length;
    });
    return encode(
      course.map((_, i) => {
        const { at, way } = along(arc[i]!);
        const [x, y] = add(at, [-way[1], way[0]], side * even[i]!);
        return [x * FINE, y * FINE];
      }),
    );
  };

  const taken: Pt[] = [];
  /** Beside the wall, as near as may be to where it goes out, with room. */
  const beside = (s: number): { s: number; to: Pt } => {
    for (let ring = 0; ring < 3; ring++) {
      for (let k = 0; k < 40; k++) {
        const u = s + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 4;
        if (u < exit + 16 || u > whole) {
          continue;
        }
        const { at, way } = along(u);
        const sides = taken.length % 2 === 0 ? [1, -1] : [-1, 1];
        for (const side of sides) {
          const n: Pt = [-way[1] * side, way[0] * side];
          let d = 4;
          while (d < 40 && everything.some((l) => inside(add(at, n, d), l))) {
            d += 1;
          }
          const to = add(at, n, d + OUT + ring * ROOM);
          if (
            d < 40 &&
            to[0] > R + 2 &&
            to[0] < fig.width - R - 2 &&
            taken.every((t) => dist(t, to) >= ROOM) &&
            everything.every(
              (l) => !inside(to, l) && toEdge(to, l) >= OUT - 1.5,
            )
          ) {
            taken.push(to);
            return { s: u, to };
          }
        }
      }
    }
    throw new Error("no room beside the tubule for what it takes back");
  };

  /** How far on one is once it has gone out and is beside the wall. */
  const GOES = 46;
  const flowOf = (
    key: string,
    of: { readonly in: number; readonly taken: readonly number[] },
    next: number,
    thin: number,
    d: readonly Pt[],
    lane: (i: number) => number,
    salt: number,
  ): FigureFlow => {
    // Which goes out at which stretch: every so many of those left.
    let left = Array.from({ length: of.in }, (_, i) => i);
    const goes = new Map<number, number>();
    of.taken.forEach((n, stretch) => {
      const out = Array.from(
        { length: n },
        (_, k) => left[Math.floor(((k + 0.5) * left.length) / n)]!,
      );
      out.forEach((i) => goes.set(i, stretch));
      left = left.filter((i) => !goes.has(i));
    });
    const inAt = (count: number) =>
      Array.from({ length: of.in }, (_, i) => i).filter(
        (i) => (goes.get(i) ?? 9) >= count - 1,
      );
    const places = of.taken.map((n, stretch) => {
      const [a, b] = takes[stretch]!;
      return Array.from({ length: n }, (_, k) => a + ((b - a) * (k + 0.5)) / n);
    });
    // The last of them in the line go out the first along the tube: no
    // dot has gone by the place it will leave at.
    const order = new Map<number, number>();
    of.taken.forEach((_, stretch) => {
      [...goes]
        .filter(([, s]) => s === stretch)
        .map(([i]) => i)
        .sort((a, b) => b - a)
        .forEach((i, k) => order.set(i, k));
    });
    const each = Array.from({ length: of.in }, (_, i) => {
      const stretch = goes.get(i);
      const leaves =
        stretch === undefined
          ? undefined
          : beside(places[stretch]![order.get(i)!]!);
      const stops = Array.from({ length: COUNTS + 1 }, (_, count) => {
        if (count === 0) {
          return -20 - i * 0.2;
        }
        if (leaves !== undefined && count > stretch! + 1) {
          return leaves.s + GOES;
        }
        const ahead = inAt(count).indexOf(i);
        // One behind another, once few enough are left for it.
        const by = count >= 3 ? thin : next;
        return count === 1
          ? Math.max(2, exit + 8 + (of.in * 0.74 - ahead) * next)
          : Math.max(2, front[count]! - ahead * by);
      });
      if (
        leaves !== undefined &&
        stops.some((s, count) => count <= stretch! + 1 && s > leaves.s - 4)
      ) {
        throw new Error(`${key} ${i} is past where it goes out`);
      }
      return { i, leaves, stops };
    });
    const round1 = (n: number) => Math.round(n * 10) / 10;
    return {
      key,
      system: key,
      d: encode(d.map(([x, y]) => [x * FINE, y * FINE])),
      sides: [fileOf(1), fileOf(-1)],
      from: round1(exit + 10),
      goes: GOES,
      each: each.map(({ i, leaves, stops }) => {
        // Spread through the corpuscle as a sunflower's seeds are.
        const r = 46 * Math.sqrt((((i + salt) % SEATS) + 0.5) / SEATS);
        const v = spread(i + salt);
        const seat: Pt = [
          heart[0] + r * Math.cos(2 * Math.PI * v),
          heart[1] + r * Math.sin(2 * Math.PI * v),
        ];
        return {
          seat: [Math.round(seat[0]), Math.round(seat[1])],
          way: encode(stops.map((s) => [Math.round(s), 100 * lane(i)])),
          ...(leaves === undefined
            ? {}
            : {
                to: [Math.round(leaves.to[0]), Math.round(leaves.to[1])],
                at: Math.round(leaves.s),
              }),
        };
      }),
    };
  };
  const round = Array.from({ length: 12 }, (_, k): Pt => [
    R * Math.cos((Math.PI * k) / 6),
    R * Math.sin((Math.PI * k) / 6),
  ]);
  const q = R * 1.05;
  const square: Pt[] = [
    [q, q],
    [-q, q],
    [-q, -q],
    [q, -q],
  ];
  const salt = flowOf(
    "salt",
    SALT,
    NEXT.wide * 6,
    NEXT.thin * 3,
    square,
    () => 0.5,
    500,
  );
  const water = flowOf(
    "water",
    WATER,
    NEXT.wide,
    NEXT.thin,
    round,
    (i) => i % 2,
    0,
  );
  return {
    prop: "urine",
    to: COUNTS,
    parts: fig.parts.map((p) => ({ key: p.key })),
    warps: [],
    flows: [water, salt],
  };
}
