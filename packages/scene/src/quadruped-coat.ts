/**
 * What a modeled Quadruped's coat wears (quadruped-modeled.ts): its
 * markings, laid over the trunk, the shoulder and haunch, the neck, the
 * face, the legs and the tail so that one pattern runs on from part to
 * part; its mane; and its tail.
 *
 * A marking is laid out in shares of the part that wears it, so it
 * moves with the part and fits any build's proportions:
 * - spots, a few large blots with uneven edges, as a Holstein's;
 * - stripes, tapered strokes hanging from the back, every other one
 *   shorter, as a tabby's or a tiger's;
 * - dots, small and round, strewn evenly, as a cheetah's;
 * - patches, blotches fitted together with the coat a net between them,
 *   as a giraffe's;
 * - bands, as wide as the gaps between them, upright along the trunk
 *   and fanning level over the haunch, as a zebra's.
 */

import { painted, tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { curve, ellipse, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp } from "./kit.ts";
import { dense, tube } from "./limb.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { frayed } from "./pile.ts";

/** What of a build the coat reads. */
export interface CoatBuild {
  readonly markings: string;
  readonly accent: string;
  readonly coat: string;
  readonly outline?: string;
  readonly headSize: number;
  readonly tail?: string;
  readonly tailTip?: string;
}

/** The trunk's frame: a point given in shares of its half length and depth. */
export interface TrunkFrame {
  readonly on: (x: number, y: number) => Vec;
  readonly rx: number;
  readonly ry: number;
  readonly tilt: number;
}

/** Whether a coat is marked over the whole body, its legs and tail too. */
export function markedAllOver(b: Pick<CoatBuild, "markings">): boolean {
  return !["none", "dorsal", "spots"].includes(b.markings);
}

/** An uneven number from -1 to 1 for each whole one, the same every time. */
function uneven(i: number, j = 0): number {
  return libm.sin(i * 12.9898 + j * 78.233 + 1.7);
}

/** Points along a quadratic Bézier. */
export function bent(a: Vec, c: Vec, z: Vec, n = 12): Vec[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const s = 1 - t;
    return [
      s * s * a[0] + 2 * s * t * c[0] + t * t * z[0],
      s * s * a[1] + 2 * s * t * c[1] + t * t * z[1],
    ] as Vec;
  });
}

/** A blot with an uneven edge round a point, in the frame of `at`. */
function blot(
  at: (x: number, y: number) => Vec,
  c: Vec,
  rx: number,
  ry: number,
  seed: number,
): Vec[] {
  const n = 9;
  return Array.from({ length: n }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / n;
    const k = 1 + 0.2 * uneven(i, seed);
    return at(c[0] + rx * k * libm.cos(a), c[1] + ry * k * libm.sin(a));
  });
}

/**
 * The corners of a honeycomb's cell, each corner moved off its place the
 * same way for every cell that shares it, and the cell drawn in from
 * them by `gap`: blotches that fit one another, the coat a net between.
 */
function cell(
  col: number,
  row: number,
  size: number,
  gap: number,
): { readonly middle: Vec; readonly corners: Vec[] } {
  const w = size * Math.sqrt(3);
  const middle: Vec = [(col + (row % 2 === 0 ? 0 : 0.5)) * w, row * 1.5 * size];
  const corners = Array.from({ length: 6 }, (_, i): Vec => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const x = middle[0] + size * libm.cos(a);
    const y = middle[1] + size * libm.sin(a);
    // Its place names it, whichever cell asks.
    const kx = Math.round((x / w) * 2);
    const ky = Math.round((y / size) * 2);
    return [
      x + 0.26 * size * uneven(kx, ky),
      y + 0.26 * size * uneven(ky + 31, kx),
    ];
  });
  const c: Vec = [
    corners.reduce((s, q) => s + q[0], 0) / 6,
    corners.reduce((s, q) => s + q[1], 0) / 6,
  ];
  return {
    middle: c,
    corners: corners.map((q) => {
      const d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
      const k = Math.max(0.2, 1 - gap / d);
      return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k] as Vec;
    }),
  };
}

/** Blotches over a patch `w` long and `h` deep, `at` from its middle. */
function net(
  at: (x: number, y: number) => Vec,
  w: number,
  h: number,
  size: number,
  color: string,
  key: string,
  shown: (x: number) => boolean = () => true,
): Element[] {
  const out: Element[] = [];
  const cols = Math.ceil(w / 2 / (size * Math.sqrt(3))) + 1;
  const rows = Math.ceil(h / 2 / (1.5 * size)) + 1;
  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) {
      const { middle, corners } = cell(col, row, size, 0.13 * size);
      if (
        Math.abs(middle[0]) > w / 2 + size ||
        Math.abs(middle[1]) > h / 2 + size ||
        !shown(middle[0])
      ) {
        continue;
      }
      out.push(
        polygon(
          corners.map((q) => at(q[0], q[1])),
          {
            key: `${key}patch${row + rows}_${col + cols}`,
            fill: color,
            stroke: null,
            join: "round",
          },
        ),
      );
    }
  }
  return out;
}

/** Dots strewn evenly over a patch `w` long and `h` deep. */
function strewn(
  at: (x: number, y: number) => Vec,
  w: number,
  h: number,
  size: number,
  apart: number,
  color: string,
  key: string,
  shown: (x: number) => boolean = () => true,
): Element[] {
  // The plastic number's pairs: each falls farthest from those before.
  const g = 1.324717957244746;
  const n = Math.max(2, Math.round((w * h) / (apart * apart)));
  return Array.from({ length: n }, (_, i) => {
    const off = 0.3 * apart;
    const x = ((((i + 0.5) / g) % 1) - 0.5) * w + off * uneven(i, 3);
    const y = ((((i + 0.5) / (g * g)) % 1) - 0.5) * h + off * uneven(i, 8);
    const k = 1 + 0.22 * uneven(i);
    return shown(x)
      ? [
          ellipse(size * k, size * 0.86 * k, {
            key: `${key}dot${i}`,
            at: at(x, y),
            fill: color,
            stroke: null,
          }),
        ]
      : [];
  }).flat();
}

/**
 * Rosettes strewn evenly over a patch: a broken ring of dark blots round
 * a middle darker than the coat, with a dot or two in it if `dotted`,
 * as a jaguar's has and a leopard's has not.
 */
function rosettes(
  at: (x: number, y: number) => Vec,
  w: number,
  h: number,
  dotted: boolean,
  color: string,
  coat: string,
  shown: (x: number) => boolean,
): Element[] {
  const size = dotted ? 0.078 : 0.054;
  const apart = dotted ? 0.232 : 0.166;
  const middle = mix(coat, color, 0.2);
  // In rows, every other one set over by half, each a little off its place.
  const cols = Math.ceil(w / apart / 2) + 1;
  const rows = Math.ceil(h / (0.87 * apart) / 2) + 1;
  const places: Vec[] = [];
  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) {
      const off = 0.11 * apart;
      places.push([
        (col + (row % 2 === 0 ? 0 : 0.5)) * apart + off * uneven(col, row),
        row * 0.87 * apart + off * uneven(row, col + 5),
      ]);
    }
  }
  return places.flatMap(([x, y], i): Element[] => {
    if (!shown(x) || Math.abs(x) > w / 2 || Math.abs(y) > h / 2) {
      return [];
    }
    const c: Vec = [x, y];
    const k = size * (1 + 0.14 * uneven(i));
    const blots = dotted ? 5 : 4;
    const ring = Array.from({ length: blots }, (_, j): Vec[] => {
      const a = (2 * Math.PI * (j + 0.3 * uneven(i, j))) / blots + i;
      return blot(
        at,
        [x + k * libm.cos(a), y + k * libm.sin(a)],
        0.4 * k,
        0.32 * k,
        i + j,
      );
    });
    return [
      group({ key: `rosette${i}` }, [
        path(P.smooth(blot(at, c, k, k, i), true), {
          key: "middle",
          fill: middle,
          stroke: null,
        }),
        path(
          ring.flatMap((q) => P.smooth(q, true)),
          { key: "ring", fill: color, stroke: null },
        ),
        ...(dotted
          ? [
              ellipse(0.2 * k, 0.17 * k, {
                key: "dot",
                at: at(x, y),
                fill: color,
                stroke: null,
              }),
            ]
          : []),
      ]),
    ];
  });
}

/** A stroke along a line, as a filled ribbon. */
function stroke(
  line: readonly Vec[],
  widths: readonly number[],
  color: string,
  key: string,
): Element {
  return path(P.smooth(ribbon(line, widths), true), {
    key,
    fill: color,
    stroke: null,
  });
}

/** How far forward on the trunk, in shares, the haunch's fan begins. */
const FAN = -0.3;

/** The share of the bands that stand along the ribs, before the fan. */
const RIBS = 0.52;

/** Where the fan's lines meet: the flank, before the stifle. */
const FLANK: Vec = [-0.26, -1.18];

/**
 * The lines a coat's bands and stripes follow round the trunk: `s` from
 * 0 at the chest to 1 at the buttock. Upright along the ribs, each from
 * the back (t 0) down to the belly (1); over the haunch, out from the
 * flank to the back's edge and round to the hams, ever more level.
 */
function flow(s: number): (t: number) => Vec {
  if (s <= RIBS) {
    const x = lerp(1.02, FAN, s / RIBS);
    return (t) => [
      x - 0.05 * libm.sin(Math.PI * t) - 0.03 * t,
      lerp(1.12, -1.1, t),
    ];
  }
  const a = (lerp(88, 204, (s - RIBS) / (1 - RIBS)) * Math.PI) / 180;
  const far = 2.4;
  const top: Vec = [
    FLANK[0] + far * 0.62 * libm.cos(a),
    FLANK[1] + far * libm.sin(a),
  ];
  // Bowed, so it leaves the back upright and runs level to the hams.
  const mid: Vec = [
    lerp(FLANK[0], top[0], 0.5) - 0.06,
    lerp(FLANK[1], top[1], 0.5) + 0.12,
  ];
  return (t) => {
    const u = 1 - t;
    return [
      u * u * top[0] + 2 * u * t * mid[0] + t * t * FLANK[0],
      u * u * top[1] + 2 * u * t * mid[1] + t * t * FLANK[1],
    ];
  };
}

/** A Holstein's blots on the trunk, each its middle and half sizes. */
const SPOTS: readonly (readonly [number, number, number, number])[] = [
  [0.5, 0.42, 0.22, 0.74],
  [-0.04, 0.72, 0.25, 0.54],
  [-0.4, -0.3, 0.17, 0.34],
  [0.28, -0.62, 0.13, 0.26],
  [-0.86, 0.5, 0.26, 0.62],
];

/**
 * The markings of the trunk, over its shoulder and haunch, in the
 * figure's frame. Only those between `from` and `to` along it, when a
 * leg's muscles wear their own share of them.
 */
export function bodyMarks(
  b: CoatBuild,
  f: TrunkFrame,
  from = -2,
  to = 2,
): Element[] {
  const color = tonesOf(b.accent).base;
  const { on, rx, ry } = f;
  const held = (x: number): boolean => x >= from && x <= to;
  if (b.markings === "spots") {
    return SPOTS.flatMap(([x, y, sx, sy], i) =>
      held(x)
        ? [
            path(P.smooth(blot(on, [x, y], sx, sy, i), true), {
              key: `spot${i}`,
              fill: color,
              stroke: null,
            }),
          ]
        : [],
    );
  }
  if (b.markings === "dots") {
    return strewn(
      (x, y) => on(x / rx, y / ry),
      2.1 * rx,
      2.1 * ry,
      0.032,
      0.112,
      color,
      "",
      (x) => held(x / rx),
    );
  }
  if (b.markings === "rosettes" || b.markings === "dottedRosettes") {
    return rosettes(
      (x, y) => on(x / rx, y / ry),
      2.1 * rx,
      2.1 * ry,
      b.markings === "dottedRosettes",
      color,
      b.coat,
      (x) => held(x / rx),
    );
  }
  if (b.markings === "patches") {
    return net(
      (x, y) => on(x / rx, y / ry),
      2.1 * rx,
      2.3 * ry,
      0.165,
      color,
      "",
      (x) => held(x / rx),
    );
  }
  if (b.markings === "bands" || b.markings === "stripes") {
    const bands = b.markings === "bands";
    const n = Math.round((bands ? 9.5 : 9) * rx) + 6;
    const out: Element[] = [];
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n;
      const line = flow(s);
      const fan = s > RIBS;
      const pitch = (1.32 * rx) / (RIBS * n);
      const reach = bands
        ? 1
        : fan
          ? 0.78 + 0.12 * uneven(i)
          : (i % 2 === 0 ? 0.72 : 0.46) + 0.08 * uneven(i);
      const pts = Array.from({ length: 9 }, (_, k): Vec => {
        const [x, y] = line((k / 8) * reach);
        // A stripe wavers a little on its way down.
        const w = bands ? 0 : 0.012 * uneven(i, k);
        return on(x + w, y);
      });
      if (!pts.some((_, k) => held(line((k / 8) * reach)[0]))) {
        continue;
      }
      const w = pitch * (bands ? 0.56 : 0.36);
      out.push(
        stroke(
          pts,
          bands
            ? fan
              ? // Broad over the rump, drawing together at the flank.
                [1.9 * w, 1.5 * w, 0.85 * w, 0.2 * w]
              : [0.95 * w, 1.05 * w, 1.05 * w, 0.6 * w]
            : [1.15 * w, w, 0.8 * w, 0],
          color,
          `stripe${i}`,
        ),
      );
      if (!bands && !fan && i % 3 === 1) {
        // Between them, some rise from the belly.
        const up = Array.from({ length: 5 }, (_, k): Vec => {
          const [x, y] = line(1 - 0.1 * k);
          return on(x - 0.05, y);
        });
        out.push(stroke(up, [0.7 * w, 0.8 * w, 0], color, `rise${i}`));
      }
    }
    return out;
  }
  return [];
}

/** The neck's share of the markings, along its middle line. */
export function neckMarks(
  b: CoatBuild,
  line: readonly Vec[],
  widths: readonly number[],
): Element[] {
  const color = tonesOf(b.accent).base;
  const n = line.length - 1;
  let long = 0;
  for (let i = 1; i <= n; i++) {
    long += Math.hypot(
      line[i]![0] - line[i - 1]![0],
      line[i]![1] - line[i - 1]![1],
    );
  }
  const deep = widths[1]!;
  /** A point `t` along the neck and `v` (-1 to 1) across it. */
  const at = (t: number, v: number): Vec => {
    const x = clamp(t) * n;
    const i = Math.min(Math.floor(x), n - 1);
    const a = line[i]!;
    const c = line[i + 1]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const w = 0.5 * lerp(deep, widths[3]!, clamp(t)) * v;
    return [
      lerp(a[0], c[0], x - i) - ((c[1] - a[1]) / d) * w,
      lerp(a[1], c[1], x - i) + ((c[0] - a[0]) / d) * w,
    ];
  };
  switch (b.markings) {
    case "spots":
      return [
        path(
          P.smooth(
            blot((x, y) => at(x, y), [0.82, 0], 0.38, 1.5, 7),
            true,
          ),
          { key: "neckSpot", fill: color, stroke: null },
        ),
      ];
    case "rosettes":
    case "dottedRosettes":
    case "dots":
      return strewn(
        (x, y) => at(0.5 + x / long, (2 * y) / deep),
        long,
        deep,
        0.028,
        0.1,
        color,
        "neck",
      );
    case "patches": {
      return net(
        (x, y) => at(0.5 + x / long, (2 * y) / deep),
        long,
        deep,
        0.14,
        color,
        "neck",
      );
    }
    case "bands":
    case "stripes": {
      const bands = b.markings === "bands";
      const count = Math.max(3, Math.round(long * (bands ? 8.5 : 6)));
      return Array.from({ length: count }, (_, i) => {
        const t = (i + 0.5) / count;
        const w = ((bands ? 0.56 : 0.34) * long) / count;
        const down = bands ? -1.1 : i % 2 === 0 ? -0.3 : 0.2;
        const pts = [1.15, 0.6, 0, down].map((v, k) =>
          at(t - 0.03 * k * (bands ? 1 : 0.6), v),
        );
        return stroke(
          pts,
          bands ? [w, w, w, 0.8 * w] : [1.2 * w, w, 0.7 * w, 0],
          color,
          `neckStripe${i}`,
        );
      });
    }
    default:
      return [];
  }
}

/**
 * A leg segment's share of the markings, from a circle of radius `ra`
 * at `a` to `rc` at `c`, as capsule draws it: bands right across it,
 * stripes from behind, dots in two rows, from `start` of the way down.
 */
export function limbMarks(
  b: CoatBuild,
  a: Vec,
  c: Vec,
  ra: number,
  rc: number,
  key: string,
  shaded: boolean,
  start?: number,
): Element[] {
  const tones = tonesOf(b.accent);
  const color = shaded ? tones.shade : tones.base;
  const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
  const along: Vec = [(c[0] - a[0]) / d, (c[1] - a[1]) / d];
  // Over the joint's own round end too, unless told where to begin.
  const from = start ?? (-0.72 * ra) / d;
  const at = (t: number, v: number): Vec => {
    const back = t < 0 ? (t * d) / ra : 0;
    const w = lerp(ra, rc, Math.max(0, t)) * v * Math.sqrt(1 - back * back);
    return [
      lerp(a[0], c[0], t) - along[1] * w,
      lerp(a[1], c[1], t) + along[0] * w,
    ];
  };
  const run = d * (1 - from);
  switch (b.markings) {
    case "bands":
    case "stripes": {
      const bands = b.markings === "bands";
      const n = Math.max(1, Math.round(run / (bands ? 0.085 : 0.15)));
      const w = ((bands ? 0.52 : 0.32) * run) / n;
      return Array.from({ length: n }, (_, i) => {
        const t = lerp(from, 1, (i + 0.5) / n);
        const sag = (0.12 * rc) / d;
        // The way across from behind: v is up to the front on a leg
        // that runs down.
        const pts = bands
          ? [at(t, -0.98), at(t + sag, 0), at(t, 0.98)]
          : [at(t, -0.97), at(t + sag, -0.35), at(t + sag, 0.35)];
        return stroke(
          pts,
          bands ? [w, w, w] : [w, 0.8 * w, 0],
          color,
          `${key}${i}`,
        );
      });
    }
    case "rosettes":
    case "dottedRosettes":
    case "dots": {
      const n = Math.max(1, Math.round(run / 0.1));
      return Array.from({ length: n }, (_, i) =>
        ellipse(0.024, 0.021, {
          key: `${key}${i}`,
          at: at(
            lerp(from, 1, (i + 0.5) / n),
            (i % 2 === 0 ? -0.5 : 0.42) + 0.12 * uneven(i),
          ),
          fill: color,
          stroke: null,
        }),
      );
    }
    case "patches": {
      // Smaller toward the foot, and gone below the knee.
      const n = Math.max(1, Math.round(run / 0.2));
      return Array.from({ length: 2 * n }, (_, i) => {
        const t = lerp(from, 1, ((i >> 1) + (i % 2 === 0 ? 0.3 : 0.75)) / n);
        const size = lerp(0.085, 0.045, t);
        const m = at(t, i % 2 === 0 ? -0.5 : 0.5);
        return path(
          P.smooth(
            blot((x, y) => [m[0] + x, m[1] + y], [0, 0], size * 0.8, size, i),
            true,
          ),
          { key: `${key}${i}`, fill: color, stroke: null },
        );
      });
    }
    default:
      return [];
  }
}

/**
 * The face's share of the markings, `hp` taking a point of the head's
 * frame to the figure's, its muzzle ending at `F` along the face.
 */
export function faceMarks(
  b: CoatBuild,
  hp: (v: Vec) => Vec,
  F: number,
): Element[] {
  const color = tonesOf(b.accent).base;
  const k = b.headSize;
  const bar = (pts: Vec[], w: number, key: string, ends = 0): Element =>
    stroke(pts.map(hp), [ends * w * k, w * k, w * k, 0], color, key);
  switch (b.markings) {
    case "stripes":
      return [
        // Down the brow, over the crown, and back along the cheek.
        bar(
          [
            [0.16, 0.34],
            [0.1, 0.27],
            [0.05, 0.2],
          ],
          0.05,
          "brow0",
          1,
        ),
        bar(
          [
            [0.04, 0.36],
            [0.0, 0.28],
            [-0.03, 0.2],
          ],
          0.05,
          "brow1",
          1,
        ),
        bar(
          [
            [-0.28, 0.06],
            [-0.14, 0.03],
            [0.02, 0.06],
          ],
          0.045,
          "cheek0",
          1,
        ),
        bar(
          [
            [-0.28, -0.06],
            [-0.14, -0.08],
            [0.02, -0.04],
          ],
          0.045,
          "cheek1",
          1,
        ),
        bar(
          [
            [-0.2, -0.24],
            [-0.08, -0.18],
            [0.06, -0.12],
          ],
          0.04,
          "cheek2",
          1,
        ),
      ];
    case "rosettes":
    case "dottedRosettes":
    case "dots":
      return [
        [-0.04, 0.25],
        [-0.13, 0.2],
        [-0.2, 0.1],
        [-0.12, 0.08],
        [-0.22, -0.02],
        [-0.12, -0.05],
        [0.02, 0.2],
        [-0.03, 0.13],
      ].map(([x, y], i) =>
        ellipse(0.02 * k, 0.018 * k, {
          key: `faceDot${i}`,
          at: hp([x!, y!]),
          fill: color,
          stroke: null,
        }),
      );
    case "patches":
      return (
        [
          [-0.17, 0.08, 0.1, 0.09],
          [-0.12, -0.11, 0.09, 0.08],
          [0.06, -0.1, 0.07, 0.06],
        ] as const
      ).map(([x, y, sx, sy], i) =>
        path(
          P.smooth(
            blot((u, v) => hp([u, v]), [x, y], sx, sy, i + 3),
            true,
          ),
          { key: `facePatch${i}`, fill: color, stroke: null },
        ),
      );
    case "bands": {
      // Round the muzzle from the nose's line to the lips, each line
      // leaning back, and across the cheek behind the eye.
      const n = Math.max(4, Math.round(F / 0.085));
      return Array.from({ length: n }, (_, i) => {
        const x = lerp(0.9 * F, -0.24, i / (n - 1));
        const w = (0.5 * (0.9 * F + 0.24)) / (n - 1);
        return stroke(
          (
            [
              [x + 0.1, 0.4],
              [x + 0.03, 0.14],
              [x + 0.0, -0.06],
              [x + 0.07, -0.36],
            ] as Vec[]
          ).map(hp),
          [w * k, 0.9 * w * k, 0.9 * w * k, 0.6 * w * k],
          color,
          `faceBand${i}`,
        );
      });
    }
    default:
      return [];
  }
}

// ----- Manes ------------------------------------------------------------------

/**
 * A closed outline as long hair ends on it: locks `size` long, each
 * swelling out of the outline by `high` and hanging over to a soft
 * point below.
 */
function locks(pts: readonly Vec[], size: number, high: number): P.Path {
  const line = dense(pts, 10);
  const n = line.length;
  const run: number[] = [0];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = line[i]!;
    const c = line[(i + 1) % n]!;
    run.push(run[i]! + Math.hypot(c[0] - a[0], c[1] - a[1]));
    area += a[0] * c[1] - c[0] * a[1];
  }
  const total = run[n]!;
  const side = area > 0 ? 1 : -1;
  const count = Math.max(5, Math.round(total / size));
  // Out along the outline's normal, and down, at steps through a lock.
  const shape: readonly Vec[] = [
    [0, 0],
    [0.5, 0.05],
    [0.9, 0.45],
    [0.62, 0.3],
  ];
  const out: Vec[] = [];
  let k = 0;
  for (let i = 0; i < count * shape.length; i++) {
    const long = 1 + 0.35 * uneven(Math.floor(i / shape.length));
    const s = (i / (count * shape.length)) * total;
    while (run[k + 1]! < s) {
      k++;
    }
    const a = line[k % n]!;
    const c = line[(k + 1) % n]!;
    const d = run[k + 1]! - run[k]! || 1;
    const t = (s - run[k]!) / d;
    const [o, down] = shape[i % shape.length]!;
    out.push([
      lerp(a[0], c[0], t) + ((c[1] - a[1]) / d) * side * high * o * long,
      lerp(a[1], c[1], t) -
        ((c[0] - a[0]) / d) * side * high * o * long -
        high * down * long,
    ]);
  }
  return P.smooth(out, true);
}

/** The edge of the neck on one side of its middle line, `v` of the way out. */
function neckEdge(
  line: readonly Vec[],
  widths: readonly number[],
  v: number,
): Vec[] {
  const n = line.length - 1;
  return line.map((c, i): Vec => {
    const a = line[Math.max(0, i - 1)]!;
    const z = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const w = 0.5 * v * lerp(widths[1]!, widths[3]!, i / n);
    return [c[0] - ((z[1] - a[1]) / d) * w, c[1] + ((z[0] - a[0]) / d) * w];
  });
}

/**
 * A mane that grows along the crest of the neck and falls down its near
 * side in locks, with a forelock over the brow, as a horse's.
 */
export function crestMane(
  b: CoatBuild,
  line: readonly Vec[],
  widths: readonly number[],
  hp: (v: Vec) => Vec,
): Element {
  const t = tonesOf(b.accent);
  const k = b.headSize;
  const filled = painted(b.outline);
  const from = 3;
  const top = neckEdge(line, widths, 1.16).slice(from);
  const low = neckEdge(line, widths, 0.08).slice(from);
  const n = top.length - 1;
  // The free edge hangs straight down, whatever the neck's slope.
  const edge: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const q = low[i]!;
    const thin = libm.sin(Math.PI * lerp(0.16, 0.92, i / n));
    const a = top[i]!;
    const fall = lerp(0.1, 0.3, thin) * k;
    edge.push([
      lerp(a[0], q[0], 0.5 * thin) - 0.02 * k,
      lerp(a[1], q[1], 0.35 + 0.45 * thin) - (i % 2 === 0 ? fall : 0.5 * fall),
    ]);
  }
  const crown = hp([-0.12, 0.31]);
  const sheet = P.smooth(
    [...top, crown, hp([-0.16, 0.16]), ...edge.reverse()],
    true,
  );
  const strands = [0.3, 0.52, 0.74].map((u, i) => {
    const j = Math.round(u * n);
    const a = top[j]!;
    const z = edge[n - j]!;
    return curve(
      [
        blend(a, z, 0.12),
        [lerp(a[0], z[0], 0.5) + 0.02 * k, lerp(a[1], z[1], 0.5)],
        blend(a, z, 0.86),
      ],
      { key: `strand${i}`, color: t.lit, width: 0.022 * k },
    );
  });
  return group({ key: "mane" }, [
    path(sheet, { key: "crest", ...filled(t.base) }),
    ...strands,
    path(
      P.smooth(
        [
          hp([-0.15, 0.27]),
          hp([-0.02, 0.36]),
          hp([0.1, 0.31]),
          hp([0.2, 0.15]),
          hp([0.12, 0.2]),
          hp([0.05, 0.14]),
          hp([0.0, 0.2]),
        ],
        true,
      ),
      { key: "forelock", ...filled(t.base) },
    ),
  ]);
}

function blend(a: Vec, c: Vec, t: number): Vec {
  return [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
}

/** A short mane standing stiff along the crest, banded with the coat. */
export function uprightMane(
  b: CoatBuild,
  line: readonly Vec[],
  widths: readonly number[],
  hp: (v: Vec) => Vec,
): Element {
  const t = tonesOf(b.accent);
  const pale = tonesOf(b.coat).base;
  const k = b.headSize;
  const filled = painted(b.outline);
  const from = 2;
  const banded = b.markings === "bands" || b.markings === "stripes";
  // It grows from inside the neck, which is drawn over its foot.
  const foot = [
    ...neckEdge(line, widths, 0.3).slice(from, -2),
    hp(banded ? [0, 0.1] : [-0.1, 0.06]),
  ];
  const edge = [
    ...neckEdge(line, widths, 0.86).slice(from, -2),
    hp(banded ? [0, 0.26] : [-0.2, 0.17]),
  ];
  const n = foot.length - 1;
  // Banded, it stands tall enough to carry the coat's own bands.
  const tall = (i: number): number =>
    (banded ? 0.2 : 0.11) * k * libm.sin(Math.PI * lerp(0.1, 0.8, i / n));
  const tip = edge.map((c, i): Vec => {
    const a = edge[Math.max(0, i - 1)]!;
    const z = edge[Math.min(n, i + 1)]!;
    const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    const h = tall(i);
    return [c[0] - ((z[1] - a[1]) / d) * h, c[1] + ((z[0] - a[0]) / d) * h];
  });
  return group({ key: "mane" }, [
    path(P.smooth([...foot, ...tip.toReversed()], true), {
      key: "brush",
      ...filled(banded ? pale : t.base),
    }),
    ...(banded
      ? Array.from({ length: n - 1 }, (_, i) => {
          const j = i + 1;
          const w =
            0.55 *
            Math.hypot(
              foot[j]![0] - foot[j - 1]![0],
              foot[j]![1] - foot[j - 1]![1],
            );
          return stroke(
            [foot[j]!, blend(foot[j]!, tip[j]!, 0.5), tip[j]!],
            [w, w, w],
            t.base,
            `tuft${i}`,
          );
        })
      : []),
    path(
      P.smooth(
        ribbon(tip.slice(1, -1), [0.01, 0.045 * k, 0.04 * k, 0.01]),
        true,
      ),
      { key: "edge", fill: t.base, stroke: null },
    ),
  ]);
}

/**
 * A ruff: long hair round the face, over the neck and the shoulder and
 * down the breast, as a male lion's, shorter and paler next the face.
 */
export function ruffMane(
  b: CoatBuild,
  hp: (v: Vec) => Vec,
  on: (x: number, y: number) => Vec,
  ground: number,
): Element {
  const t = tonesOf(b.accent);
  const k = b.headSize;
  // Long hair lies on the ground it reaches, with room for its locks.
  const lain = (pts: readonly Vec[], hair: number): Vec[] =>
    pts.map(([x, y]): Vec => [x, Math.max(y, ground + hair)]);
  const filled = painted(b.outline);
  const around = (s: number): Vec[] => [
    hp([0.12, 0.3 + 0.16 * s]),
    hp([-0.14, 0.4 + 0.2 * s]),
    hp([-0.5 - 0.06 * s, 0.3 + 0.12 * s]),
    blend(hp([-0.6, 0.0]), on(0.4, 1.0), 0.75 * s),
    blend(hp([-0.5, -0.3]), on(0.34, 0.1), s),
    blend(hp([-0.34, -0.46]), on(0.62, -0.72), s),
    blend(hp([-0.1, -0.5]), on(1.02, -0.6), 0.85 * s),
    hp([0.12, -0.4 - 0.16 * s]),
    hp([0.2, -0.2]),
    hp([0.1, 0.1]),
  ];
  return group({ key: "mane" }, [
    path(locks(lain(around(1), 0.17 * k), 0.2 * k, 0.1 * k), {
      key: "outer",
      ...filled(t.base),
    }),
    path(locks(lain(around(0.12), 0.2 * k), 0.17 * k, 0.07 * k), {
      key: "inner",
      fill: mix(t.lit, b.coat, 0.42),
      stroke: null,
    }),
  ]);
}

// ----- Tails ------------------------------------------------------------------

/** How much of a tail's end its tip's color covers, by length. */
const TIP = 0.24;

/**
 * A furred or haired tail of a modeled body along its line: "brush",
 * close fur tapering to a round end; "bush", full toward its end, as a
 * fox's; "hair", a fall of long hair from the dock, as a horse's. Rings
 * of the coat's markings go round it.
 */
export function drawBrush(
  b: CoatBuild,
  line: readonly Vec[],
  width: number,
): Element {
  const filled = painted(b.outline);
  const coat = tonesOf(b.coat).base;
  const accent = tonesOf(b.accent);
  if (b.tail === "hair") {
    const widths = [0.5, 1.1, 1.5, 1.5, 1.1, 0.12].map((w) => w * width);
    const strand = (v: number, key: string): Element => {
      const n = line.length - 1;
      return curve(
        line
          .slice(3, -2)
          .map((c, i): Vec => [
            c[0] + v * width * (0.2 + 0.5 * ((i + 3) / n)),
            c[1],
          ]),
        { key, color: accent.lit, width: 0.022 },
      );
    };
    return group({ key: "tail" }, [
      path(P.smooth(ribbon(line, widths), true), {
        key: "hair",
        ...filled(accent.base),
      }),
      strand(-0.55, "strand0"),
      strand(0.25, "strand1"),
    ]);
  }
  if (b.tail === "plume") {
    return drawPlume(b, line, width);
  }
  const bush = b.tail === "bush";
  const widths = (
    bush ? [0.7, 1.1, 1.75, 1.95, 1.5, 0.35] : [1.25, 1.05, 0.95, 0.85, 0.6]
  ).map((w) => w * width);
  const at = (t: number): number => {
    const x = clamp(t) * (widths.length - 1);
    const i = Math.min(Math.floor(x), widths.length - 2);
    return lerp(widths[i]!, widths[i + 1]!, x - i);
  };
  const n = line.length - 1;
  const shape = bush
    ? P.smooth(ribbon(line, widths), true)
    : tube(line, widths);
  const marks: Element[] = [];
  if (markedAllOver(b) && b.markings !== "patches") {
    const bands = b.markings === "dots" ? 4 : 7;
    const start = b.markings === "dots" ? 0.55 : 0.14;
    for (let i = 0; i < bands; i++) {
      const t = lerp(start, 0.98, i / bands);
      const j = Math.max(1, Math.round(t * n));
      const a = line[j - 1]!;
      const c = line[j]!;
      const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const w = 0.55 * at(t);
      const across: Vec = [(-(c[1] - a[1]) / d) * w, ((c[0] - a[0]) / d) * w];
      marks.push(
        stroke(
          [
            [c[0] - across[0], c[1] - across[1]],
            c,
            [c[0] + across[0], c[1] + across[1]],
          ],
          [0.5 * width, 0.42 * width, 0.5 * width],
          accent.base,
          `ring${i}`,
        ),
      );
    }
  }
  const tip = (): Element[] => {
    if (b.tailTip === undefined) {
      return [];
    }
    const from = Math.round(n * (1 - TIP));
    const c = line[from]!;
    const a = line[from - 1]!;
    const end = line[n]!;
    const way = Math.hypot(end[0] - c[0], end[1] - c[1]) || 1;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const u: Vec = [(c[0] - a[0]) / d, (c[1] - a[1]) / d];
    const w = at(1 - TIP);
    // From across the tail to past its end, in the tail's own outline.
    const corner = (x: number, y: number): Vec => [
      c[0] + u[0] * x - u[1] * y,
      c[1] + u[1] * x + u[0] * y,
    ];
    return [
      group({ key: "tailTip", clip: shape }, [
        polygon(
          [
            corner(0.06 * way, -1.6 * w),
            corner(-0.08 * way, -0.2 * w),
            corner(0.1 * way, 0.2 * w),
            corner(-0.02 * way, 1.6 * w),
            corner(2 * way, 2.4 * w),
            corner(2 * way, -2.4 * w),
          ],
          { key: "end", fill: tonesOf(b.tailTip).base, stroke: null },
        ),
      ]),
    ];
  };
  return group({ key: "tail" }, [
    path(shape, { key: "tailFill", ...filled(coat) }),
    ...(marks.length === 0
      ? []
      : [group({ key: "tailMarks", clip: shape }, marks)]),
    ...tip(),
  ]);
}

/**
 * A full tail as wide as a body, its long hairs standing off it all the
 * way round and pale at their ends, so it wears a light fringe: a tree
 * squirrel's.
 */
function drawPlume(b: CoatBuild, line: readonly Vec[], width: number): Element {
  const filled = painted(b.outline);
  const coat = tonesOf(b.coat);
  const widths = [0.5, 1.1, 1.5, 1.7, 1.75, 1.65, 1.2, 0.08].map(
    (w) => w * width,
  );
  const n = line.length - 1;
  const shape = (share: number, long: number, seed: number): Vec[] => {
    const pts = ribbon(
      line,
      widths.map((w) => w * share),
    );
    const left = pts.slice(0, n + 1);
    const right = pts.slice(n + 1).reverse();
    const hair = {
      long: (t: number) => long * width * Math.min(1, 0.25 + 2.2 * t),
      every: 0.16 * width,
      lean: 1.5,
    };
    return [
      ...frayed(left, 1, { ...hair, seed }),
      ...frayed(right, -1, { ...hair, seed: seed + 5 }).reverse(),
    ];
  };
  // Hairs lying along it, at its middle and to each side.
  const lie = mix(coat.base, coat.shade, 0.55);
  const strands = [-0.42, 0, 0.42].map((v, i) =>
    curve(
      line.slice(3, -2).map((c, k): Vec => {
        const [a, z] = [line[k + 2]!, line[k + 4]!];
        const d = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
        const w = 0.62 * v * width * (0.6 + (k + 3) / n);
        return [c[0] - ((z[1] - a[1]) / d) * w, c[1] + ((z[0] - a[0]) / d) * w];
      }),
      { key: `strand${i}`, color: lie, width: 0.05 * width },
    ),
  );
  return group({ key: "tail" }, [
    ...(b.tailTip === undefined
      ? []
      : [
          polygon(shape(1, 0.5, 3), {
            key: "fringe",
            ...filled(tonesOf(b.tailTip).base),
          }),
        ]),
    polygon(shape(b.tailTip === undefined ? 1 : 0.8, 0.36, 7), {
      key: "tailFill",
      ...(b.tailTip === undefined
        ? filled(coat.base)
        : { fill: coat.base, stroke: null }),
    }),
    ...strands,
  ]);
}

/**
 * The line of a plume in an S: out from the rump and up, forward along
 * the back, and its end curled away again. `over` degrees turn it with
 * the trunk, and `stream` (0 to 1) lays it out level behind, as it runs.
 */
export function plumeLine(
  root: Vec,
  long: number,
  over: number,
  stream: number,
): Vec[] {
  const n = 18;
  const each = long / n;
  const out: Vec[] = [root];
  let at = root;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    // Degrees from straight ahead: back and up, upright, then back.
    const held =
      s < 0.55
        ? lerp(178, 66, libm.sin((Math.PI / 2) * (s / 0.55)))
        : lerp(66, 176, (s - 0.55) / 0.45);
    const a =
      (lerp(held - over, 184 - 16 * libm.sin(2 * Math.PI * s), stream) *
        Math.PI) /
      180;
    at = [at[0] + each * libm.cos(a), at[1] + each * libm.sin(a)];
    out.push(at);
  }
  return out;
}

/**
 * The line of a tail that trails from the rump: down and out, its end
 * turned a little away, `carried` degrees above that, as a dog holds its
 * own up in a sickle; laid back along the ground where it meets it.
 */
export function trailLine(
  root: Vec,
  long: number,
  ground: number,
  carried: number,
): Vec[] {
  const n = 16;
  const out: Vec[] = [root];
  let at = root;
  const each = long / n;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    // Out from the rump, down, and away again at the end.
    const hang = 222 + 44 * libm.sin(Math.PI * Math.min(1, 1.25 * s)) - 10 * s;
    const a = ((hang - carried * (0.72 + 0.6 * s)) * Math.PI) / 180;
    let next: Vec = [at[0] + each * libm.cos(a), at[1] + each * libm.sin(a)];
    // A tail held up from a low rump rises from there.
    if (next[1] < ground && next[1] <= at[1]) {
      const down = Math.max(0, at[1] - ground);
      next = [
        at[0] - Math.sqrt(Math.max(0, each * each - down * down)),
        Math.min(at[1], ground),
      ];
    }
    out.push(next);
    at = next;
  }
  return out;
}

/** A fall of hair from the dock: out over it, then straight down. */
export function fallLine(
  root: Vec,
  long: number,
  ground: number,
  swing: number,
): Vec[] {
  const fall = Math.min(long, Math.max(0.12, root[1] - ground));
  const a = ((188 - 0.55 * swing) * Math.PI) / 180;
  const out: Vec = [root[0] + 0.2 * libm.cos(a), root[1] + 0.2 * libm.sin(a)];
  const drift = 0.16 * libm.sin((swing * Math.PI) / 180);
  const low: Vec = [out[0] - 0.1 - drift * fall, root[1] - fall];
  return bent(
    root,
    [out[0] - 0.05, out[1] + 0.06],
    [out[0] - 0.05, lerp(out[1], low[1], 0.35)],
  ).concat(
    bent(
      [out[0] - 0.05, lerp(out[1], low[1], 0.35)],
      [out[0] - 0.08, lerp(out[1], low[1], 0.7)],
      low,
    ).slice(1),
  );
}
