/**
 * The air a flying bird's wing turns, drawn in a lens below the bird:
 * what Avian's `lift` draws (notebooks/assets.md, "How a bird flies").
 *
 * The lens shows the wing cut across at the middle of its span, as a
 * plate does, the leading edge ahead and the thin trailing edge behind,
 * and the air streaming past it. The wing turns the air: it meets the
 * wing a little rising ahead of it and leaves the trailing edge turned
 * down, and the push the wing gives the air down, the air gives the wing
 * up, as lift. The same flow is faster over the top than under it, so
 * the pressure above is lower than below, and that difference is the
 * lift; the two are one account. Parcels of air let go ahead of the wing
 * together, in a line, do not meet again behind it: those over the top
 * reach the trailing edge first.
 *
 * The flow is a Joukowski airfoil's, the image of a circle through z = 1
 * under z = ζ + 1/ζ, with the circulation that makes the air leave the
 * sharp trailing edge smoothly (the Kutta condition), so its streamlines,
 * speeds and pressures are those of steady flow round that section. The
 * flapping stroke changes it: on the downstroke the wing moves down
 * through the air, which comes at it from ahead and below, so its lift
 * tilts forward, the thrust that drives the bird on; on the upstroke, the
 * wing partly folded, it gives little. Taken stroke by stroke as steady
 * flow, the picture is a judged one.
 */

import type { Element } from "./draw.ts";
import { circle, group, line, path } from "./draw.ts";
import type { Box, Vec } from "./geometry.ts";
import { clamp, smoothstep, wrap } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

type C = readonly [number, number];

const cadd = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const csub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const cmul = (a: C, b: C): C => [
  a[0] * b[0] - a[1] * b[1],
  a[0] * b[1] + a[1] * b[0],
];
const cdiv = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cexp = (t: number): C => [libm.cos(t), libm.sin(t)];
const cabs = (a: C): number => Math.hypot(a[0], a[1]);
const csqrt = (a: C): C => {
  const m = cabs(a);
  const re = Math.sqrt(Math.max(0, (m + a[0]) / 2));
  const im = Math.sqrt(Math.max(0, (m - a[0]) / 2));
  return [re, a[1] < 0 ? -im : im];
};

/** The section's thickness and camber, as the circle's offset from the origin. */
const EPS = 0.09;
const DELTA = 0.15;
const MU: C = [-EPS, DELTA];
const RADIUS = Math.hypot(1 + EPS, DELTA);
/** The angle of attack at which the section gives no lift. */
const BETA = libm.asin(DELTA / RADIUS);

/**
 * The half-width of what the lens shows, in the section's units, and
 * the point of the stream at its middle: the chord is about four, from
 * the leading edge at -2 to the trailing edge at 2, and the lens shows
 * a little of the air ahead of it and more than a chord of its wake,
 * where the lines of parcels come off it parted.
 */
const WINDOW = 5.5;
const CENTER = 1.8;

const DEG = Math.PI / 180;

/** The angle of attack gliding, and the most the downstroke adds to it, in degrees. */
const GLIDE = 3;
const DOWN = 3;
/**
 * The share of a wingbeat's lift the upstroke gives, where a kind gives
 * none of its own: little, for most birds' upstroke is fast and nearly
 * neutral, the wing partly folded (a judged share).
 */
export const UPSTROKE = 0.1;
/** How far the stroke turns the air meeting the wing, at its fastest, in degrees. */
const STROKE = 22;

/** The pressures drawn, in steps of how far from the free stream's, as a share of its dynamic pressure. */
const LEVELS = [0.2, 0.32, 0.48, 0.7, 1, 1.4];

/** The air's colors: its streamlines, its parcels, and the pressures. */
const SKY = "#e4eef6";
const STREAM = "#7f97b0";
const PARCEL = "#2c3e57";
const LOW = "#3a78d6";
const HIGH = "#e8743b";
const LIFT = "#23824f";
const WASH = "#3d5f96";
const RIM = "#9aa9b8";
const ONCOMING = "#4a6a8f";
const FLIGHT = "#c0703a";
const CUT = "#f2f2f2";

/** The lens: where it sits below the bird, and its radius. */
export interface Lens {
  readonly at: Vec;
  readonly radius: number;
}

/** The lens below a bird whose box, facing right, is given. */
export function lensOf(box: readonly [number, number, number, number]): Lens {
  const [x0, y0, x1] = box;
  const w = x1 - x0;
  const radius = 1.25 * w;
  return { at: [(x0 + x1) / 2, y0 - 0.1 * w - radius], radius };
}

/**
 * The box of a bird and its lens: the lens is sized by the perched
 * bird's box, and the box holds it, its arrows and the bird flying.
 */
export function lensBox(
  box: readonly [number, number, number, number],
  flying: Box,
): readonly [number, number, number, number] {
  const { at, radius } = lensOf(box);
  return [
    Math.min(box[0], flying.x0, at[0] - radius * 1.02),
    at[1] - radius * 1.45,
    Math.max(box[2], flying.x1, at[0] + radius * 1.36),
    Math.max(box[3], flying.y1),
  ];
}

/**
 * How the wing meets the air at a point of the flapping stroke, from
 * -1 (the upstroke at its fastest) through 0 (gliding) to 1 (the
 * downstroke at its fastest).
 */
export interface Stroke {
  /** The angle of attack, radians. */
  readonly attack: number;
  /** How far the air meeting the wing is turned up from level, radians. */
  readonly meets: number;
  /** The lift, as a share of the lift gliding. */
  readonly lift: number;
}

export function strokeOf(s: number, upstroke = UPSTROKE): Stroke {
  const meets = STROKE * s * DEG;
  const speed2 = 1 / (libm.cos(meets) * libm.cos(meets));
  const glide = libm.sin(GLIDE * DEG + BETA);
  if (s >= 0) {
    const attack = (GLIDE + DOWN * s) * DEG;
    return { attack, meets, lift: (speed2 * libm.sin(attack + BETA)) / glide };
  }
  // On the upstroke the bird sets its wing to give the share of a
  // wingbeat's lift its kind gives then, the lift falling from the
  // glide's to that at the stroke's fastest.
  const most = strokeOf(1).lift * (upstroke / (1 - upstroke));
  const lift = 1 + (most - 1) * -s;
  const attack = libm.asin(clamp((lift * glide) / speed2, -1, 1)) - BETA;
  return { attack, meets, lift };
}

/**
 * Where a bird is in its stroke, -1 to 1, as `flap` counts it: Avian
 * lowers the wing by the sine of the phase, so it moves down fastest
 * at a whole beat and up fastest, the wing partly folded, at half a
 * one. A bird that has not begun to flap glides, and the first quarter
 * beat eases it in.
 */
export function strokeAt(flap: number): number {
  if (flap === 0) {
    return 0;
  }
  const phase = wrap(flap);
  return libm.cos(2 * Math.PI * phase) * smoothstep(clamp(flap * 4));
}

/** The flow round the section at an angle of attack, the free stream's speed 1. */
interface Flow {
  readonly attack: number;
  readonly gamma: number;
}

function flowOf(attack: number): Flow {
  return { attack, gamma: 4 * Math.PI * RADIUS * libm.sin(attack + BETA) };
}

/** The point of the circle's plane outside it that maps to z. */
function zetaOf(z: C): C {
  const root = csqrt(csub(cmul(z, z), [4, 0]));
  const a: C = [(z[0] + root[0]) / 2, (z[1] + root[1]) / 2];
  const b: C = [(z[0] - root[0]) / 2, (z[1] - root[1]) / 2];
  return cabs(csub(a, MU)) >= cabs(csub(b, MU)) ? a : b;
}

/** The air's velocity at z, outside the section. */
function velocity(f: Flow, z: C): C {
  let zeta = zetaOf(z);
  const off = csub(zeta, MU);
  const r = cabs(off);
  if (r < RADIUS * 1.0005) {
    zeta = cadd(MU, [
      (off[0] / r) * RADIUS * 1.0005,
      (off[1] / r) * RADIUS * 1.0005,
    ]);
  }
  const d = csub(zeta, MU);
  const dw = cadd(
    csub(
      cexp(-f.attack),
      cdiv(cmul([RADIUS * RADIUS, 0], cexp(f.attack)), cmul(d, d)),
    ),
    cdiv([0, f.gamma / (2 * Math.PI)], d),
  );
  const dz = csub([1, 0], cdiv([1, 0], cmul(zeta, zeta)));
  if (cabs(dz) < 1e-6) {
    return [0, 0];
  }
  const w = cdiv(dw, dz);
  return [w[0], -w[1]];
}

/** A parcel carried by the flow from z for a time. */
function carried(f: Flow, z: C, time: number, dt = 0.04): C {
  let p = z;
  let t = 0;
  while (t < time - 1e-9) {
    const h = Math.min(dt, time - t);
    const k1 = velocity(f, p);
    const k2 = velocity(f, [p[0] + (h / 2) * k1[0], p[1] + (h / 2) * k1[1]]);
    const k3 = velocity(f, [p[0] + (h / 2) * k2[0], p[1] + (h / 2) * k2[1]]);
    const k4 = velocity(f, [p[0] + h * k3[0], p[1] + h * k3[1]]);
    p = [
      p[0] + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      p[1] + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    ];
    t += h;
  }
  return p;
}

/** The section's outline, leading edge to trailing edge over the top and back under. */
function outline(): C[] {
  const out: C[] = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    const zeta = cadd(MU, [RADIUS * libm.cos(t), RADIUS * libm.sin(t)]);
    out.push(cadd(zeta, cdiv([1, 0], zeta)));
  }
  return out;
}

const OUTLINE = outline();

/** Where along the chord the lift is drawn from, and the upper surface's height there. */
const LIFT_AT = (Math.min(...OUTLINE.map((z) => z[0])) + 2) / 2 - 1;
const UPPER = Math.max(
  ...OUTLINE.filter((z) => Math.abs(z[0] - LIFT_AT) < 0.12).map((z) => z[1]),
);

/** The section's leading edge, its farthest point forward; the trailing edge is at 2. */
const LEADING = Math.min(...OUTLINE.map((z) => z[0]));

/** The section's middle, from its leading edge to its trailing edge. */
const MIDDLE = (LEADING + 2) / 2;

/** Rows of air either side of the section, across the stream, in its units. */
// None lies where the line of air meeting the leading edge does, from
// about -0.55 on the downstroke to -0.05 on the upstroke, where a parcel
// would stand at the leading edge.
const ROWS = [-3.6, -2.7, -1.9, -1.3, -0.8, 0.1, 0.6, 1.2, 1.9, 2.7, 3.6];
/** How many of the rows pass under the section; the rest pass over it. */
const UNDER = 5;
/** How far apart, along the stream, the lines of parcels are let go. */
const SPACING = 1.5;
/** How far ahead of the section the parcels are let go, and for how long they are followed. */
const AHEAD = 5;
const LINES = 8;

/** Where a parcel in a row is let go, ahead of the section across the stream. */
function startOf(f: Flow, row: number): C {
  const along = cexp(f.attack);
  return [
    MIDDLE - AHEAD * along[0] - row * along[1],
    -AHEAD * along[1] + row * along[0],
  ];
}

/**
 * The air round the section at a point of the stroke, in the section's
 * own units, the chord along x from the leading edge to the trailing
 * edge at 2: the pressure at a point, against the free stream's and as
 * a share of its dynamic pressure, and where a parcel let go ahead of
 * the section in a row is after a time.
 */
export function airOf(
  stroke: number,
  upstroke = UPSTROKE,
): {
  readonly pressure: (z: C) => number;
  readonly parcel: (row: number, time: number) => C;
  readonly leading: number;
} {
  const f = flowOf(strokeOf(stroke, upstroke).attack);
  return {
    pressure: (z) => {
      const v = velocity(f, z);
      return 1 - (v[0] * v[0] + v[1] * v[1]);
    },
    parcel: (row, time) => carried(f, startOf(f, row), time),
    leading: LEADING,
  };
}

export interface LiftOf {
  /** The count of lines of parcels let go: the air streams on as it grows. */
  readonly count: number;
  /** Where in the stroke the wing is, -1 to 1 (strokeAt). */
  readonly stroke: number;
  /** The share of a wingbeat's lift its upstroke gives (UPSTROKE where its kind gives none). */
  readonly upstroke: number;
  /** The lens, and the line across the wing where it is cut, its leading edge's end first. */
  readonly lens: Lens;
  readonly cut: readonly [Vec, Vec];
  /** The wing's color, and its secondaries', which make its trailing edge. */
  readonly color: string;
  readonly feathers: string;
}

/**
 * The lens and what it shows, and the anchors of its parts. Bird units,
 * the bird facing right: the air comes from the right.
 */
export function drawLift(l: LiftOf): {
  readonly under: Element[];
  readonly over: Element[];
} {
  const fr = frameOf(l);
  const { st, f, shown, back } = fr;
  const { at, radius } = l.lens;
  const start = (row: number): C => startOf(f, row);

  // The pressures: lower than the free stream's where the air is
  // faster, higher where it is slower, each level a region bounded by
  // the contour where the pressure crosses it, found between samples on
  // a grid by straight-line interpolation (marching squares). Inside the
  // section the samples are its surface's, so no gap opens round it.
  const cells = 56;
  const size = (2 * radius) / cells;
  const q = 1 / (libm.cos(st.meets) * libm.cos(st.meets));
  const grid: number[][] = [];
  for (let i = 0; i <= cells; i++) {
    const col: number[] = [];
    for (let j = 0; j <= cells; j++) {
      const v = velocity(
        f,
        back([at[0] - radius + i * size, at[1] - radius + j * size]),
      );
      col.push(q * (1 - (v[0] * v[0] + v[1] * v[1])));
    }
    grid.push(col);
  }
  const clip = P.circle(at[0], at[1], radius);
  const tint = (key: string, color: string, sign: number): Element =>
    group(
      { key, clip },
      LEVELS.map((level, b) =>
        path(
          above(grid, (v) => sign * v - level, at, radius, size),
          {
            key: `band${b}`,
            fill: color,
            stroke: null,
            opacity: 0.12,
          },
        ),
      ),
    );

  // The streamlines, each followed from ahead of the lens to past it.
  const streams: Element[] = ROWS.map((row, i) => {
    const pts: Vec[] = [];
    let p = start(row);
    for (let n = 0; n < 260; n++) {
      pts.push(shown(p));
      p = carried(f, p, 0.04, 0.04);
    }
    return path(P.polyline(pts), {
      key: `stream${i}`,
      fill: null,
      stroke: STREAM,
      width: radius * 0.008,
    });
  });

  // Lines of parcels let go together ahead of the section, each a
  // spacing after the last; the count moves them on.
  // A line is drawn whole until it meets the wing, then as two halves,
  // over it and under it, which never join again.
  const phase = wrap(l.count);
  const lines: Element[] = [];
  const join = (key: string, pts: readonly Vec[]): Element =>
    path(P.polyline(pts), {
      key,
      fill: null,
      stroke: PARCEL,
      width: radius * 0.007,
      opacity: 0.55,
    });
  for (let n = 0; n < LINES; n++) {
    const time = (n + phase) * SPACING;
    const zs = ROWS.map((row) => carried(f, start(row), time));
    const pts = zs.map(shown);
    const whole =
      zs[UNDER - 1]![0] < LEADING - 0.15 && zs[UNDER]![0] < LEADING - 0.15;
    lines.push(
      group({ key: `line${n}` }, [
        ...(whole
          ? [join("join", pts)]
          : [
              join("under", pts.slice(0, UNDER)),
              join("over", pts.slice(UNDER)),
            ]),
        ...pts.map((p, i) =>
          circle(radius * 0.022, {
            key: `p${i}`,
            at: p,
            fill: PARCEL,
            stroke: null,
          }),
        ),
      ]),
    );
  }

  // The section: the front, thick over the arm's bones, in the wing's
  // color, and the secondaries making the thin trailing edge.
  const section = OUTLINE.map(shown);
  const rear = OUTLINE.filter((z) => z[0] > MIDDLE + 0.6).map(shown);
  const wing = group({ key: "wingSection" }, [
    path(P.polyline(section, true), {
      key: "fill",
      fill: l.color,
      stroke: "#3b2f25",
      width: radius * 0.008,
      join: "round",
    }),
    path(P.polyline(rear, true), {
      key: "trailing",
      fill: l.feathers,
      stroke: null,
    }),
  ]);

  const a = fr.anchors;
  // The air meeting the wing, coming into the lens toward its leading
  // edge: the bird's speed and, in the stroke, the wing's own motion up
  // or down, taken together.
  const along = cexp(f.attack);
  const outside = (k: number): Vec => {
    // Back up the stream from the leading edge to k lens radii out.
    let t = 0;
    const z = (t: number): C => [LEADING - t * along[0], 0.1 - t * along[1]];
    while (Math.hypot(z(t)[0] - CENTER, z(t)[1]) < k * WINDOW && t < 20) {
      t += 0.02;
    }
    return shown(z(t));
  };
  const oncoming = arrow(
    "oncoming",
    outside(1.33),
    outside(1.04),
    ONCOMING,
    radius * 0.026,
  );
  // Under the lens, the way the bird flies and, from its head, the
  // wing's motion in the stroke, down on the downstroke: the air meets
  // the wing against the two together.
  const base = at[1] - radius * 1.1;
  const flight = arrow(
    "flight",
    [at[0] - radius * 0.35, base],
    [at[0] + radius * 0.25, base],
    FLIGHT,
    radius * 0.022,
  );
  const moving = clamp(Math.abs(l.stroke) * 3);
  const motion = group({ key: "wingMotion", opacity: smoothstep(moving) }, [
    arrow(
      "arrow",
      [at[0] + radius * 0.25, base],
      [at[0] + radius * 0.25, base - radius * 0.32 * l.stroke],
      FLIGHT,
      radius * 0.018,
    ),
  ]);
  const under: Element[] = [
    group({ key: "lens" }, [
      circle(radius, {
        key: "glass",
        at,
        fill: SKY,
        stroke: RIM,
        width: radius * 0.016,
      }),
    ]),
    tint("lowPressure", LOW, -1),
    tint("highPressure", HIGH, 1),
    group({ key: "streamlines", clip }, streams),
    group({ key: "parcels", clip }, lines),
    wing,
    oncoming,
    flight,
    motion,
    arrow("downwash", a["trailingEdge"]!, a["downwash"]!, WASH, radius * 0.02),
    arrow("lift", fr.from, a["lift"]!, LIFT, radius * 0.03),
  ];
  // Over the bird: the line across the wing where it is cut, and from
  // its two ends the lines to the lens.
  const over: Element[] = [
    group({ key: "leaders" }, leaders(l.cut, at, radius)),
    line(l.cut[0], l.cut[1], {
      key: "cutLine",
      color: CUT,
      width: radius * 0.014,
      cap: "round",
    }),
  ];
  return { under, over };
}

/**
 * The section's frame in the lens, turned so the free stream, along its
 * angle of attack, meets it turned up by the stroke, then mirrored so the
 * air comes from ahead of a bird facing right; and its parts' anchors.
 */
function frameOf(l: LiftOf): {
  readonly st: Stroke;
  readonly f: Flow;
  readonly shown: (z: C) => Vec;
  readonly back: (p: Vec) => C;
  readonly from: Vec;
  readonly anchors: Record<string, Vec>;
} {
  const st = strokeOf(l.stroke, l.upstroke);
  const f = flowOf(st.attack);
  const { at, radius } = l.lens;
  const k = radius / WINDOW;
  const turn = st.meets - st.attack;
  const [c, s] = [libm.cos(turn), libm.sin(turn)];
  const shown = (z: C): Vec => {
    const x = z[0] - CENTER;
    const y = z[1];
    return [at[0] - k * (c * x - s * y), at[1] + k * (s * x + c * y)];
  };
  const back = (p: Vec): C => {
    const u = -(p[0] - at[0]) / k;
    const v = (p[1] - at[1]) / k;
    return [c * u + s * v + CENTER, -s * u + c * v];
  };
  // The lift, square to the air meeting the wing, from its upper
  // surface a quarter of the way back, so that a small one shows; and
  // the air leaving the trailing edge, turned down.
  const from = shown([LIFT_AT, UPPER + 0.06]);
  const up: Vec = [libm.sin(st.meets), libm.cos(st.meets)];
  const length = radius * 0.42 * st.lift;
  const tip: Vec = [from[0] + up[0] * length, from[1] + up[1] * length];
  return {
    st,
    f,
    shown,
    back,
    from,
    anchors: {
      lens: at,
      wingSection: shown([MIDDLE, DELTA]),
      lift: tip,
      lowPressure: shown([MIDDLE - 0.4, 1.3]),
      highPressure: shown([MIDDLE - 0.4, -1.0]),
      downwash: shown(carried(f, [2.3, 0], 0.9)),
      leadingEdge: shown([LEADING, DELTA]),
      trailingEdge: shown([2.3, 0]),
    },
  };
}

/**
 * The parts the lens draws, by key, for a lesson to name. The keys inside them (glass,
 * trailing, point and the like) are none of Avian's parts, so that a
 * name such as "head" or "disc" never points into the lens.
 */
export const LIFT_PARTS = [
  "lens",
  "cutLine",
  "flight",
  "oncoming",
  "wingMotion",
  "wingSection",
  "streamlines",
  "parcels",
  "lowPressure",
  "highPressure",
  "downwash",
  "lift",
] as const;

/** Where the lens's parts are, for a lesson to point at. */
export function liftAnchors(l: LiftOf): Record<string, Vec> {
  return frameOf(l).anchors;
}

/**
 * The two lines from the cut across the wing to the lens: from its end
 * on the right to the lens's right side and from the other to its left,
 * a little above the middle, so they run outside the lens.
 */
function leaders(cut: readonly [Vec, Vec], to: Vec, big: number): Element[] {
  const [left, right] =
    cut[0][0] <= cut[1][0] ? [cut[0], cut[1]] : [cut[1], cut[0]];
  // Where a line from p just touches the lens, on the side given.
  const touch = (p: Vec, side: number): Vec => {
    const d = Math.hypot(p[0] - to[0], p[1] - to[1]);
    const a =
      libm.atan2(p[1] - to[1], p[0] - to[0]) +
      side * libm.acos(Math.min(1, big / d));
    return [to[0] + big * libm.cos(a), to[1] + big * libm.sin(a)];
  };
  return [
    line(left, touch(left, 1), {
      key: "leader0",
      color: RIM,
      width: big * 0.008,
    }),
    line(right, touch(right, -1), {
      key: "leader1",
      color: RIM,
      width: big * 0.008,
    }),
  ];
}

/**
 * The region where a field sampled on a grid is above zero, as one
 * path of a polygon a cell: each cell's corners above zero and, along
 * its edges, the points where the field crosses zero, found by straight
 * interpolation, so the region's edge is a contour and not a stair.
 */
function above(
  grid: readonly (readonly number[])[],
  value: (v: number) => number,
  at: Vec,
  radius: number,
  size: number,
): P.Path {
  const out: P.Path[] = [];
  const n = grid.length - 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const corners: [Vec, number][] = (
        [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ] as const
      ).map(([a, b]) => [
        [at[0] - radius + a * size, at[1] - radius + b * size],
        value(grid[a]![b]!),
      ]);
      if (corners.every(([, v]) => v <= 0)) {
        continue;
      }
      const poly: Vec[] = [];
      for (let k = 0; k < 4; k++) {
        const [p, a] = corners[k]!;
        const [q, b] = corners[(k + 1) % 4]!;
        if (a > 0) {
          poly.push(p);
        }
        if (a > 0 !== b > 0) {
          const t = a / (a - b);
          poly.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
      }
      out.push(P.polyline(poly, true));
    }
  }
  return out.flat();
}

/** An arrow from one point to another, its head at the second. */
function arrow(
  key: string,
  from: Vec,
  to: Vec,
  color: string,
  width: number,
): Element {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.max(Math.hypot(dx, dy), 1e-9);
  const u: Vec = [dx / d, dy / d];
  const n: Vec = [-u[1], u[0]];
  const head = Math.min(width * 4, d * 0.5);
  const base: Vec = [to[0] - u[0] * head, to[1] - u[1] * head];
  return group({ key }, [
    line(from, base, { key: "shaft", color, width, cap: "round" }),
    path(
      P.polyline(
        [
          to,
          [base[0] + n[0] * head * 0.6, base[1] + n[1] * head * 0.6],
          [base[0] - n[0] * head * 0.6, base[1] - n[1] * head * 0.6],
        ],
        true,
      ),
      { key: "point", fill: color, stroke: null },
    ),
  ]);
}
