/**
 * A hammerhead from above and from below (notebooks/assets.md, "Five
 * fish, and the one thing each is asked about"): the views that show
 * what its head is. Fish draws every other shark from the side.
 *
 * Its body swims side to side, so from above the swim is seen as it is:
 * a wave runs back along it, small at the head and large at the tail.
 *
 * Of each pair, the part keyed without a number is the shark's right
 * one, as with a ray (fish-disc.ts).
 */

import { painted, tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { FishBuild } from "./fish.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys, unseenIn } from "./unseen.ts";

const PEN = 0.016;
const DARK = "#1d1512";
const GAPE = "#3d1a1e";

/** A shark's length, snout to the tail's root, at proportions 1. */
const LENGTH = 2.4;

interface Frame {
  readonly S: number;
  readonly nose: number;
  /** Its greatest half-width, and its hammer's. */
  readonly W: number;
  readonly H: number;
  /** A point a share `t` along it and `y` out to its left, as it swims. */
  readonly at: (t: number, y: number) => Vec;
}

function frameOf(b: FishBuild): Frame {
  const S = LENGTH * b.q.length;
  const nose = 0.56 * S;
  const { phase } = cycle(b.swim);
  const far = phase === 0 ? 0 : libm.sin(Math.PI * phase);
  const bend = (t: number): number =>
    far *
    (1 + 0.5 * b.feeling.flee) *
    S *
    (0.012 + 0.085 * t * t) *
    libm.sin(2 * Math.PI * (2 * phase - 0.62 * t));
  const at = (t: number, y: number): Vec => {
    if (far === 0) {
      return [nose - S * t, y];
    }
    const e = 0.004;
    const slope = (bend(t + e) - bend(t - e)) / (2 * e * S);
    const n = 1 / Math.sqrt(1 + slope * slope);
    // Out from the bent line of its back, square to it.
    return [nose - S * t + y * slope * n, bend(t) + y * n];
  };
  return { S, nose, W: 0.094 * S * b.q.depth, H: 0.155 * S * b.q.head, at };
}

/** Its half-width along the body, behind the hammer. */
const WIDTHS: readonly (readonly [number, number])[] = [
  [0.1, 0.56],
  [0.16, 0.7],
  [0.26, 0.96],
  [0.34, 1],
  [0.48, 0.86],
  [0.64, 0.56],
  [0.8, 0.3],
  [0.92, 0.17],
  [1, 0.14],
];

function halfWidth(f: Frame, t: number): number {
  const i = Math.max(
    1,
    WIDTHS.findIndex((w) => w[0] >= t),
  );
  const [a, z] = [WIDTHS[i - 1]!, WIDTHS[i]!];
  return f.W * lerp(a[1], z[1], smoothstep((t - a[0]) / (z[0] - a[0])));
}

/**
 * The hammer's left half, its middle to its tip and back to the neck:
 * a notch at the very middle and another halfway out, scalloping the
 * front, and the tip squared off, where the eye is. [back along the
 * body, out to the side], shares of its length and of the hammer.
 */
const HAMMER: readonly (readonly [number, number])[] = [
  [0.011, 0],
  [0.005, 0.07],
  [0, 0.2],
  [0.003, 0.34],
  [0.012, 0.42],
  [0.008, 0.52],
  [0.014, 0.7],
  [0.026, 0.86],
  [0.036, 0.94],
  [0.046, 1],
  [0.078, 1],
  [0.086, 0.93],
  [0.086, 0.8],
  [0.09, 0.62],
  [0.1, 0.46],
  [0.114, 0.36],
];

const hammerHalf = (f: Frame, side: 1 | -1): Vec[] =>
  HAMMER.map(([t, y]) => f.at(t, side * y * f.H));

/** The whole outline: hammer, flanks and the stalk before the tail. */
function outlineOf(f: Frame): Vec[] {
  const flank = (side: 1 | -1): Vec[] =>
    Array.from({ length: 25 }, (_, i) => {
      const t = lerp(0.15, 1, i / 24);
      return f.at(t, side * halfWidth(f, t));
    });
  return [
    ...hammerHalf(f, 1),
    ...flank(1),
    ...flank(-1).reverse(),
    ...hammerHalf(f, -1).reverse().slice(0, -1),
  ];
}

const key = (name: string, side: number, right: number): string =>
  side === right ? name : `${name}2`;

/** The side its right is drawn on, facing right. */
const rightOf = (b: FishBuild): 1 | -1 => (b.view === "below" ? 1 : -1);

/** A paired fin, its root along the body from `t0` to `t1`. */
function fin(
  f: Frame,
  side: 1 | -1,
  t0: number,
  t1: number,
  reach: number,
  back: number,
): Vec[] {
  const y = (t: number): number => side * halfWidth(f, t) * 0.8;
  const out = side * (halfWidth(f, t0) + reach * f.S);
  const tip = t0 + back;
  return [
    f.at(t0, y(t0)),
    f.at(lerp(t0, tip, 0.45), lerp(y(t0), out, 0.62)),
    f.at(tip - 0.012, out * 0.985),
    f.at(tip + 0.006, out * 0.97),
    f.at(lerp(t1, tip, 0.5), lerp(y(t1), out, 0.4)),
    f.at(t1, y(t1)),
  ];
}

/** The tail fin from above: an upright blade, seen on its edge. */
function tailOf(f: Frame, b: FishBuild): Vec[] {
  const T = 0.2 * b.q.tail;
  const n = 12;
  const edge = (side: 1 | -1): Vec[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      return f.at(0.975 + T * u, side * f.W * 0.14 * (1 - u * u));
    });
  return [...edge(1), ...edge(-1).reverse()];
}

/** A fin on its back, from above a blade on its edge. */
function blade(f: Frame, t0: number, t1: number, w: number): Vec[] {
  const n = 10;
  const edge = (side: 1 | -1): Vec[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      return f.at(
        lerp(t0, t1, u),
        side * f.W * w * libm.sin(Math.PI * libm.pow(u, 0.7)),
      );
    });
  return [...edge(1), ...edge(-1).reverse()];
}

function parts(b: FishBuild): Element[] {
  const f = frameOf(b);
  const fill = painted(b.outline);
  const under = b.view === "below";
  const right = rightOf(b);
  const c = b.colors;
  const flank = tonesOf(c.flank).base;
  const skin = under
    ? tonesOf(c.belly ?? mix(c.flank, "#f6f3ea", 0.6)).base
    : tonesOf(c.back ?? c.flank).base;
  const rim = under ? mix(skin, flank, 0.6) : flank;
  const ink = under ? mix(skin, "#140f0c", 0.62) : toned(skin, -0.2);
  const fins = under ? mix(skin, flank, 0.35) : tonesOf(c.fins).base;
  const out: Element[] = [];
  for (const side of [1, -1] as const) {
    out.push(
      path(P.smooth(fin(f, side, 0.57, 0.65, 0.052 * b.q.pelvic, 0.07), true), {
        key: key("pelvicFin", side, right),
        ...fill(fins),
      }),
      path(
        P.smooth(fin(f, side, 0.23, 0.36, 0.17 * b.q.pectoral, 0.165), true),
        { key: key("pectoralFin", side, right), ...fill(fins) },
      ),
    );
  }
  const shape = outlineOf(f);
  // A paler side shows round its back, and its back round its belly.
  const inner: Vec[] = [
    ...HAMMER.map(([t, y]) => f.at(t + 0.004, 0.965 * y * f.H)),
    ...Array.from({ length: 25 }, (_, i) => {
      const t = lerp(0.15, 0.99, i / 24);
      return f.at(t, 0.86 * halfWidth(f, t));
    }),
    ...Array.from({ length: 25 }, (_, i) => {
      const t = lerp(0.99, 0.15, i / 24);
      return f.at(t, -0.86 * halfWidth(f, t));
    }),
    ...HAMMER.map(([t, y]) => f.at(t + 0.004, -0.965 * y * f.H)).reverse(),
  ];
  out.push(
    group({ key: "body" }, [
      path(P.polyline(shape, true), { key: "shape", ...fill(rim) }),
      path(P.polyline(inner, true), {
        key: under ? "underside" : "back",
        fill: skin,
        stroke: null,
      }),
    ]),
  );
  out.push(
    path(P.polyline(tailOf(f, b), true), { key: "tailFin", ...fill(fins) }),
  );
  if (!under) {
    out.push(
      path(P.polyline(blade(f, 0.31, 0.47, 0.13 * b.q.dorsal), true), {
        key: "dorsalFin",
        fill: toned(skin, -0.07),
        stroke: null,
      }),
      path(P.polyline(blade(f, 0.79, 0.85, 0.07), true), {
        key: "dorsalFin2",
        fill: toned(skin, -0.07),
        stroke: null,
      }),
    );
  }
  const head: Element[] = [
    group({ key: "hammer" }, [
      path(
        P.polyline(
          [...hammerHalf(f, 1), ...hammerHalf(f, -1).reverse().slice(0, -1)],
          true,
        ),
        { key: "shape", fill: skin, stroke: null },
      ),
    ]),
  ];
  if (under) {
    if (b.ampullae) {
      head.push(poresOf(f, ink));
    }
    head.push(mouthOf(b, f, ink));
  }
  for (const side of [1, -1] as const) {
    // A slot along the front edge, just in from the eye.
    head.push(
      path(
        P.smooth([
          f.at(0.02, side * 0.8 * f.H),
          f.at(0.036, side * 0.85 * f.H),
          f.at(0.046, side * 0.93 * f.H),
        ]),
        {
          key: key("nostril", side, right),
          color: ink,
          width: 0,
          pen: PEN * 1.6,
          cap: "round",
        },
      ),
      eyeOf(b, f, side, key("eye", side, right)),
    );
    const slits = Array.from({ length: 5 }, (_, i) => {
      const t = 0.175 + 0.021 * i;
      const w = halfWidth(f, t);
      const [y0, y1] = under ? [0.5, 0.92] : [0.86, 1];
      return path(
        P.smooth([
          f.at(t, side * y0 * w),
          f.at(t + 0.006, (side * (y0 + y1) * w) / 2),
          f.at(t + 0.002, side * y1 * w),
        ]),
        {
          key: `slit${i}`,
          color: ink,
          width: 0,
          pen: PEN * 1.5,
          cap: "round",
        },
      );
    });
    head.push(group({ key: key("gillSlits", side, right) }, slits));
  }
  out.push(group({ key: "head" }, head));
  return out;
}

/** An eye in the end of the hammer, looking out to its side. */
function eyeOf(b: FishBuild, f: Frame, side: 1 | -1, name: string): Element {
  const at = f.at(0.061, side * 0.985 * f.H);
  const R = 0.0135 * f.S * clamp(b.q.eye, 0.6, 1.6);
  return group({ key: name, at }, [
    circle(R, { key: "iris", fill: b.colors.iris, stroke: null }),
    circle(R * 0.56, { key: "pupil", fill: DARK, stroke: null }),
  ]);
}

/** The pores it feels other animals' electricity by, all over the hammer. */
function poresOf(f: Frame, ink: string): Element {
  const pores: Element[] = [];
  for (let i = 0; pores.length < 64 && i < 200; i++) {
    const u = (0.5 + i * 0.7548776662) % 1;
    const v = (0.5 + i * 0.569840291) % 1;
    const y = (2 * v - 1) * 0.92;
    const t = lerp(0.022, 0.072, u);
    if (Math.abs(y) < 0.36 && t > 0.06) {
      continue;
    }
    pores.push(
      circle(0.0026 * f.S, {
        key: `pore${pores.length}`,
        at: f.at(t, y * f.H),
        fill: ink,
        stroke: null,
      }),
    );
  }
  return group({ key: "ampullae" }, pores);
}

const MOUTH_AT = 0.098;

function openOf(b: FishBuild): number {
  const { feed } = b.feeling;
  const bite = b.gulp === 0 ? 0 : libm.sin(Math.PI * cycle(b.gulp).phase);
  return clamp(b.open ?? 0.85 * feed + (feed > 0 ? 0.15 : 1) * bite);
}

/** The mouth, a crescent under the back of the hammer. */
function mouthOf(b: FishBuild, f: Frame, ink: string): Element {
  const open = openOf(b);
  const w = 0.3 * f.H * b.q.mouth;
  const lip = (d: number): Vec[] =>
    Array.from({ length: 13 }, (_, i) => {
      const u = -1 + i / 6;
      return f.at(MOUTH_AT + 0.016 * u * u + d * (1 - u * u), u * w);
    });
  const [upper, lower] = [lip(-0.006 * open), lip(0.034 * open)];
  const teeth = Array.from({ length: 9 }, (_, i) => {
    const u = -0.8 + 0.2 * i;
    const t = MOUTH_AT + 0.016 * u * u - 0.006 * open * (1 - u * u);
    return polygon(
      [
        f.at(t, (u - 0.08) * w),
        f.at(t + 0.011 * open * (1 - 0.5 * u * u), u * w),
        f.at(t, (u + 0.08) * w),
      ],
      { key: `tooth${i}`, fill: "#f4f1e8", stroke: null },
    );
  });
  return group({ key: "mouth" }, [
    ...(open > 0.02
      ? [
          path(P.polyline([...upper, ...lower.reverse()], true), {
            key: "gape",
            fill: GAPE,
            stroke: null,
          }),
          ...(b.teeth ? [group({ key: "teeth" }, teeth)] : []),
        ]
      : []),
    path(P.smooth(upper), {
      key: "lip",
      color: ink,
      width: 0,
      pen: PEN * 1.8,
      cap: "round",
    }),
  ]);
}

/** The hammerhead drawn from above or below, facing right. */
export const drawTop = (b: FishBuild): Element[] => parts(b);

const VIEWED: Readonly<Record<string, string>> = {
  mouth: "mouth",
  belly: "underside",
  dorsal: "dorsalFin",
};

const drawnOf = (b: FishBuild): Set<string> => {
  const keys = drawnKeys(parts(b));
  return new Set(Object.keys(VIEWED).filter((a) => keys.has(VIEWED[a]!)));
};

/** The anchors this view hides, each with the view that shows it. */
export function topAbsent(b: FishBuild): Record<string, string> {
  return unseenIn(
    Object.keys(VIEWED),
    b.view,
    ["above", "below"] as const,
    (view) => drawnOf({ ...b, view }),
  );
}

export function topAnchors(b: FishBuild): Record<string, Vec> {
  const f = frameOf(b);
  const r = rightOf(b);
  const drawn = drawnOf(b);
  const out: Record<string, Vec> = {
    nose: f.at(0.005, 0),
    mouth: f.at(MOUTH_AT, 0),
    eye: f.at(0.061, r * 0.985 * f.H),
    head: f.at(0.05, 0),
    gills: f.at(0.21, r * 0.86 * halfWidth(f, 0.21)),
    dorsal: f.at(0.39, 0),
    pectoral: fin(f, r, 0.23, 0.36, 0.17 * b.q.pectoral, 0.165)[2]!,
    tail: f.at(0.975 + 0.2 * b.q.tail, 0),
    belly: f.at(0.45, 0),
  };
  return Object.fromEntries(
    Object.entries(out).filter(([a]) => !(a in VIEWED) || drawn.has(a)),
  );
}

/** Its box: the fish at rest, with room for the swing of its tail. */
export function topBounds(b: FishBuild): [number, number, number, number] {
  const f = frameOf({ ...b, swim: 0 });
  const pts = [
    ...outlineOf(f),
    ...tailOf(f, b),
    ...fin(f, 1, 0.23, 0.36, 0.17 * b.q.pectoral, 0.165),
  ];
  const y = Math.max(...pts.map((p) => Math.abs(p[1])), 0.13 * f.S) + 0.04;
  return [
    Math.min(...pts.map((p) => p[0])) - 0.04,
    -y,
    Math.max(...pts.map((p) => p[0])) + 0.04,
    y,
  ];
}
