/**
 * A beetle's wing cases, its elytra, as what they are: the two halves of
 * the dome over its back, each one rigid, curved shell (notebooks/assets.md,
 * "Beetles").
 *
 * Shut, they meet down the middle. To fly, each turns whole on a hinge at
 * its front corner, swinging out and up, and shows its hollow inner side;
 * the hind wing folded beneath it swings out after it, and its folded
 * outer half opens. A shell is a surface in the body's frame, found at any
 * place along it and round it, so its outline, its inner side, its spots
 * and its edge are all of one surface, and it keeps its size and its shape
 * however far it is turned.
 */

import { painted, toned } from "./anatomy.ts";
import type { Placed } from "./arthropod.ts";
import type { Element } from "./draw.ts";
import { group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import type { Camera, V3 } from "./tube.ts";
import {
  add3,
  cross3,
  dot3,
  norm3,
  project,
  rotate3,
  scale3,
  sub3,
  toViewer,
} from "./tube.ts";
import * as libm from "./libm.ts";

/** The dome its cases make, shut: where it lies and its half outline. */
export interface Dome {
  /** The abdomen's first ring, whose frame the dome is in. */
  readonly root: Placed;
  readonly length: number;
  /** Half its width and its height at its widest. */
  readonly rx: number;
  readonly ry: number;
  /** Its width along it, a share of rx, front (0) to back (1). */
  readonly shape: (u: number) => number;
}

/** One wing case, turned as far as it is open. */
export interface Case {
  readonly side: -1 | 1;
  /** A point of it: along it, 0 to 1, and round it, 0 its inner edge. */
  readonly at: (u: number, round: number) => V3;
}

/** How far round its side of the dome a case reaches, in degrees. */
const ROUND = 104;

/**
 * How a case is held in flight, in degrees from shut: swung out from the
 * middle, its tip lifted, and rolled about its length.
 */
const OUT = 55;
const LIFT = 40;
const ROLL = 20;

/** What dulls a case's hollow inner side, which has none of its gloss. */
const LINING = "#4a3b30";

/** Stations along a case and places round it, in its outline. */
const ALONG = 26;

/** How far the cases are open and their hind wings out, of how far it flies. */
export function caseShares(open: number): {
  readonly cases: number;
  readonly wings: number;
} {
  return {
    cases: smoothstep(clamp(open / 0.65)),
    wings: smoothstep(clamp((open - 0.35) / 0.65)),
  };
}

/** The two cases of a dome, turned out and up by `share` of all the way. */
export function casesOf(d: Dome, share: number): readonly [Case, Case] {
  const { front, dir, up } = d.root;
  const of = (side: -1 | 1): Case => {
    const shut = (u: number, round: number): V3 => {
      const w = Math.max(0.02, d.shape(u));
      const a = (round * ROUND * Math.PI) / 180;
      return add3(
        add3(front, scale3(dir, d.length * u)),
        add3(scale3(up, d.ry * w * libm.cos(a)), [
          0,
          side * d.rx * w * libm.sin(a),
          0,
        ]),
      );
    };
    // The hinge, at its front corner, beside the middle of the back.
    const hinge = shut(0.02, 0.42);
    const turn = (v: V3): V3 => {
      // Out from the middle, then its tip up, then rolled so its inner
      // side looks back and down over the wing.
      let t = rotate3(v, dir, side * ROLL * share);
      t = rotate3(t, up, -side * OUT * share);
      const along = rotate3(dir, up, -side * OUT * share);
      const across = norm3(cross3(along, up));
      return rotate3(t, across, LIFT * share);
    };
    return {
      side,
      at: (u, round) =>
        share === 0
          ? shut(u, round)
          : add3(hinge, turn(sub3(shut(u, round), hinge))),
    };
  };
  return [of(1), of(-1)];
}

/** How far a case's outer side turns to the viewer at a place, more than 0 seen. */
function facing(c: Case, cam: Camera, u: number, round: number): number {
  const e = 0.004;
  const u0 = clamp(u - e);
  const u1 = clamp(u + e);
  const along = sub3(c.at(u1, round), c.at(u0, round));
  const across = sub3(c.at(u, round + e), c.at(u, round - e));
  return c.side * dot3(cross3(across, along), toViewer(cam));
}

/** The run of a case round it that is seen from outside, at one station. */
function seenAt(c: Case, cam: Camera, u: number): [number, number] | undefined {
  const n = 16;
  const f = Array.from({ length: n + 1 }, (_, i) => facing(c, cam, u, i / n));
  // Where the surface turns from the viewer, found between two places.
  const edge = (i: number): number => {
    let lo = i / n;
    let hi = (i + 1) / n;
    const from = f[i]! > 0;
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2;
      if (facing(c, cam, u, m) > 0 === from) {
        lo = m;
      } else {
        hi = m;
      }
    }
    return (lo + hi) / 2;
  };
  let best: [number, number] | undefined;
  for (let i = 0; i <= n; i++) {
    if (f[i]! <= 0) {
      continue;
    }
    let j = i;
    while (j < n && f[j + 1]! > 0) {
      j++;
    }
    const run: [number, number] = [
      i === 0 ? 0 : edge(i - 1),
      j === n ? 1 : edge(j),
    ];
    if (best === undefined || run[1] - run[0] > best[1] - best[0]) {
      best = run;
    }
    i = j;
  }
  return best;
}

/** The outline of a band of a case, between two places round it at each station. */
function band(
  c: Case,
  cam: Camera,
  runs: readonly (readonly [number, readonly [number, number]])[],
): Vec[] {
  // Round its ends as well as along its sides.
  const steps = 6;
  const end = ([u, [a, z]]: (typeof runs)[number], back: boolean): Vec[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = back ? 1 - i / steps : i / steps;
      return project(cam, c.at(u, lerp(a, z, t)));
    });
  return [
    ...runs.map(([u, [a]]) => project(cam, c.at(u, a))),
    ...end(runs.at(-1)!, false),
    ...[...runs].reverse().map(([u, [, z]]) => project(cam, c.at(u, z))),
    ...end(runs[0]!, true),
  ];
}

/** What a case is drawn with. */
export interface CasePaint {
  readonly color: string;
  readonly accent: string;
  readonly outline?: string;
  readonly tone: (color: string, k: number) => string;
  /** The step into shade of one on the far side. */
  readonly far: number;
  /** Its spots: along it, degrees round the dome, and their half sizes. */
  readonly spots: readonly (readonly [number, number])[];
  readonly spotLong: number;
  readonly spotWide: number;
  /** Half the width of the line down its inner edge. */
  readonly line: number;
}

/** One wing case: its hollow inner side, its outer side, spots and edge. */
export function drawCase(c: Case, cam: Camera, p: CasePaint): Element {
  const us = Array.from(
    { length: ALONG + 1 },
    (_, i) => (1 - libm.cos((Math.PI * i) / ALONG)) / 2,
  );
  const seen = us.map((u) => seenAt(c, cam, u));
  const els: Element[] = [];
  const inner = p.tone(mix(toned(p.color, -0.1), LINING, 0.4), p.far - 0.1);
  // The inner side shows where the outer side is turned away: all of it
  // between its edges, under what is seen of the outer side.
  if (seen.some((r) => r === undefined || r[0] > 0.02)) {
    els.push(
      polygon(
        band(
          c,
          cam,
          us.map((u) => [u, [0, 1]]),
        ),
        { key: "inner", ...painted(p.outline)(inner) },
      ),
    );
  }
  const shell = p.tone(p.color, p.far);
  for (const [k, run] of runsOf(
    us,
    (i) => seen[i] ?? [0, 0],
    (r) => r[1] - r[0] > 1e-3,
  )) {
    els.push(
      polygon(band(c, cam, run), {
        key: k === 0 ? "shell" : `shell${k}`,
        ...painted(p.outline)(shell),
      }),
    );
  }
  const spots = p.spots.flatMap(([at, degrees], i) =>
    spotOf(c, cam, p, i, at, degrees),
  );
  if (spots.length > 0) {
    els.push(group({ key: "pattern" }, spots));
  }
  // Its inner edge, where the two meet when they are shut.
  const rim = us
    .filter((_, i) => seen[i] !== undefined && seen[i][0] < 0.02)
    .map((u) => project(cam, c.at(u, 0)));
  if (rim.length > 2) {
    els.push(
      path(P.polyline(rim), {
        key: "suture",
        color: p.tone(toned(p.color, -0.3), p.far),
        width: 2 * p.line,
        cap: "round",
        join: "round",
      }),
    );
  }
  return group({ key: c.side === 1 ? "elytraFar" : "elytra" }, els);
}

/** The runs of stations whose band is wide enough to draw, each numbered. */
function runsOf(
  us: readonly number[],
  of: (i: number) => readonly [number, number],
  wide: (run: readonly [number, number]) => boolean,
): [number, [number, readonly [number, number]][]][] {
  const out: [number, readonly [number, number]][][] = [];
  let open = false;
  for (const [i, u] of us.entries()) {
    const r = of(i);
    if (!wide(r)) {
      open = false;
      continue;
    }
    if (!open) {
      out.push([]);
      open = true;
    }
    out.at(-1)!.push([u, r]);
  }
  return out.filter((r) => r.length > 1).map((r, k) => [k, r]);
}

/** A spot of a case, where it is seen: a round patch of its surface. */
function spotOf(
  c: Case,
  cam: Camera,
  p: CasePaint,
  i: number,
  at: number,
  degrees: number,
): Element[] {
  const middle = seenAt(c, cam, at);
  const round = degrees / ROUND;
  if (middle === undefined || round < middle[0] || round > middle[1]) {
    return [];
  }
  const n = 20;
  const pts = Array.from({ length: n }, (_, m): Vec => {
    const a = (2 * Math.PI * m) / n;
    const u = clamp(at + p.spotLong * libm.cos(a));
    const run = seenAt(c, cam, u) ?? middle;
    const r = round + (p.spotWide / ROUND) * libm.sin(a);
    return project(
      cam,
      c.at(u, Math.min(Math.max(r, run[0]), Math.min(run[1], 1))),
    );
  });
  return [
    polygon(pts, {
      key: `spot${i}`,
      fill: p.tone(p.accent, p.far),
      stroke: null,
    }),
  ];
}

/** A place along a hind wing whose outer half is folded back, 0, to out, 1. */
export function unfolded(s: number, out: number): number {
  return s <= 0.5 ? s : 0.5 - (s - 0.5) * libm.cos(Math.PI * out);
}
