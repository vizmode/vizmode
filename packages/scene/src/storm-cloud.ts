/**
 * Clouds as they look, for Storms (storms.ts): a thunderhead from its flat,
 * dark foot to its anvil, a hurricane from above and its sheet of high
 * cloud, and the sky, the ground and the rain around them.
 *
 * A thunderhead is some forty masses, placed by hand, each with a few small
 * billows that break its edge. Each is drawn in up to four flat tones, lit
 * from the upper left, the far ones first, so that the bright top of one
 * stands against the shade of the next. One set of masses makes every
 * cloud, and everything about it follows from `Thunderhead`, so it grows,
 * spreads, leans, twists and falls apart without a jump. Small ones draw
 * one mass in two or in four.
 */

import { closedAll, ramp } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import type { Gradient } from "./element.ts";
import { clamp, lerp } from "./kit.ts";
import { cos, exp, sin } from "./libm.ts";
import type { Path, Subpath } from "./path.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

const TAU = 2 * Math.PI;
/** A cloud is always on its own sky or sea, so its colors are exact in both themes: sunlit white stays white on a light page. */
const OWN = { held: false } as const;
type Paint = string | Gradient;
type Tones = readonly [lit: string, mid: string, shade: string, deep: string];
/** Loops filled as one shape, flat or shaded. */
export const patch = (
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element => path(closedAll(loops), { fill, stroke: null, ...extra });
/** The same for a cloud, on its own sky. */
const puff = (
  loops: readonly (readonly Vec[])[],
  fill: Paint,
  extra: Record<string, unknown> = {},
): Element => patch(loops, fill, { ...OWN, ...extra });

/** A billow in full sun, and one low on the far side. */
const SUNLIT: Tones = ["#fffdf6", "#f0f3f6", "#d5dee8", "#b4c2d2"];
const SHADED: Tones = ["#8c9bad", "#7c8c9f", "#6b7c90", "#5b6b80"];
const toneAt = (d: number): Tones =>
  SUNLIT.map((c, i) => mix(c, SHADED[i]!, clamp(d))) as unknown as Tones;

/** A round mass with bumps all around its edge, one curve to a bump. */
function billow(
  [x, y]: Vec,
  rx: number,
  ry: number,
  n: number,
  seed: number,
  bump = 0.52,
): Subpath {
  const at = Array.from({ length: n }, (_, k): Vec => {
    const a = (TAU * (k + 0.8 * (hashed(k, seed) - 0.5))) / n + seed;
    const far = 0.92 + 0.16 * hashed(k, seed + 77);
    return [x + rx * far * cos(a), y + ry * far * sin(a)];
  });
  const pts: number[] = [...at[0]!];
  for (let k = 0; k < n; k++) {
    const [ax, ay] = at[k]!;
    const [bx, by] = at[(k + 1) % n]!;
    const long = Math.max(1e-6, Math.hypot(bx - ax, by - ay));
    const [tx, ty] = [(bx - ax) / long, (by - ay) / long];
    // Outward is to the right of the way around.
    const h = bump * long * (0.85 + 0.4 * hashed(k, seed + 31));
    pts.push(
      ax + ty * h - 0.08 * tx * long,
      ay - tx * h - 0.08 * ty * long,
      bx + ty * h + 0.08 * tx * long,
      by - tx * h + 0.08 * ty * long,
      bx,
      by,
    );
  }
  return { closed: true, pts };
}
const filled = (
  subs: Path,
  fill: Paint,
  key: string,
  extra: Record<string, unknown> = {},
): Element => path(subs, { fill, stroke: null, key, ...OWN, ...extra });

/**
 * The masses a storm's towers are made of, the far ones first: how far to
 * the side (1 is half its width), how high (1 is its top), and how large (1
 * is its height).
 */
const MASSES: readonly (readonly [side: number, up: number, r: number])[] = [
  [0.26, 0.9, 0.1],
  [-0.05, 0.905, 0.115],
  [-0.34, 0.87, 0.1],
  [0.52, 0.82, 0.105],
  [-0.5, 0.79, 0.1],
  [0.18, 0.8, 0.14],
  [-0.2, 0.77, 0.13],
  [0.68, 0.7, 0.1],
  [0.42, 0.69, 0.13],
  [-0.62, 0.67, 0.11],
  [-0.36, 0.63, 0.13],
  [0.06, 0.66, 0.14],
  [0.8, 0.57, 0.105],
  [0.56, 0.55, 0.13],
  [-0.74, 0.54, 0.11],
  [0.24, 0.53, 0.14],
  [-0.14, 0.5, 0.145],
  [-0.48, 0.5, 0.13],
  [0.92, 0.43, 0.11],
  [-0.86, 0.41, 0.11],
  [0.68, 0.4, 0.13],
  [0.4, 0.39, 0.14],
  [-0.62, 0.36, 0.135],
  [0.08, 0.37, 0.145],
  [-0.28, 0.34, 0.145],
  [1.0, 0.28, 0.11],
  [-0.98, 0.27, 0.11],
  [0.82, 0.24, 0.13],
  [0.54, 0.23, 0.14],
  [-0.78, 0.21, 0.13],
  [0.22, 0.22, 0.145],
  [-0.46, 0.19, 0.145],
  [-0.1, 0.2, 0.14],
  [1.08, 0.13, 0.1],
  [-1.06, 0.12, 0.1],
  [0.9, 0.09, 0.12],
  [0.64, 0.08, 0.13],
  [-0.88, 0.07, 0.115],
  [0.34, 0.07, 0.13],
  [-0.6, 0.05, 0.125],
  [0.04, 0.06, 0.135],
  [-0.3, 0.05, 0.13],
];
export interface Thunderhead {
  readonly x: number;
  readonly base: number;
  readonly top: number;
  readonly half: number;
  /** How far its anvil reaches upwind and down, and how much of it there is. */
  readonly up: number;
  readonly down: number;
  readonly anvil: number;
  readonly lean: number;
  /** How far it has fallen apart, from 0 to 1. */
  readonly worn?: number;
  /** How far its towers are twisted around its middle, from 0 to 1. */
  readonly twist?: number;
  /** How young it is, from 1 to 0: rounder, and as wide at its top as below. */
  readonly young?: number;
  /** Draws one in so many of its masses, larger, where it is small or one of many. */
  readonly every?: 1 | 2 | 4;
}
/** A mass and the small billows that break its edge, as loops: [x, y, rx, ry, bumps, seed]. */
type Lump = readonly [number, number, number, number, number, number];
const lumpsOf = (
  c: Thunderhead,
  i: number,
  seed: number,
): { lumps: Lump[]; dim: number } => {
  const [side, up, size] = MASSES[i]!;
  const { worn = 0, twist = 0, every = 1, young = 0 } = c;
  const tall = c.top - c.base;
  const left =
    1 - worn * (0.1 + 0.5 * hashed(i, seed + 90)) * (1.15 - 0.6 * up);
  const r =
    size * tall * left * ({ 1: 1, 2: 1.3, 4: 1.75 }[every] + 0.45 * young);
  const x =
    c.x +
    side * c.half * (1 - 0.3 * up * up + young * (0.75 * up - 0.2)) +
    c.lean * up * up +
    0.16 * twist * c.half * sin(7 * up + 1.2);
  const y =
    c.base +
    up * tall -
    0.2 * twist * side * r +
    0.25 * worn * r * (hashed(i, seed + 91) - 0.5);
  const id = 40 * seed + 13 * i;
  const small = Array.from(
    { length: { 1: 3, 2: 2, 4: 1 }[every] },
    (_, k): Lump => {
      // Most sit along the top and the sides, where the edge is seen.
      const a = (-0.08 + 0.42 * (k + 0.75 * hashed(id + k, 1))) * Math.PI;
      const s = r * (0.3 + 0.34 * hashed(id + k, 2));
      const far = r * (0.86 + 0.16 * hashed(id + k, 4));
      return [
        x + 1.08 * far * cos(a),
        y + 0.92 * far * sin(a),
        s,
        0.92 * s,
        5,
        id + k + 1,
      ];
    },
  );
  return {
    lumps: [[x, y, 1.08 * r, 0.94 * r, 8, id], ...small],
    dim: clamp(
      0.34 +
        0.56 * side -
        0.34 * up +
        0.62 * ramp(-up, -0.42, 0.02) -
        0.25 * worn,
      0,
      1,
    ),
  };
};
const LIT: Vec = [-0.62, 0.78];
const massOf = (c: Thunderhead, i: number, seed: number): Element[] => {
  const { lumps, dim } = lumpsOf(c, i, seed);
  const hue = toneAt(dim);
  // By its place alone, so that no tone comes or goes as a storm ages.
  const shaded = lumpsOf({ ...c, worn: 0 }, i, seed).dim > 0.62;
  return (
    [
      [1, 3],
      [0.87, 2],
      [0.66, 1],
      [0.38, 0],
    ] as const
  )
    .slice(0, c.every === 4 || shaded ? 3 : 4)
    .map(([k, h], j) =>
      filled(
        lumps.map(([x, y, rx, ry, n, s]) =>
          billow(
            [x + LIT[0] * (1 - k) * rx, y + LIT[1] * (1 - k) * ry],
            k * rx,
            k * ry,
            n,
            s,
          ),
        ),
        hue[h],
        `m${i}t${j}`,
      ),
    );
};
const anvilOf = (c: Thunderhead): Element[] => {
  const g = c.anvil;
  if (g <= 0.02) {
    return [];
  }
  const x = c.x + c.lean;
  const [l, r] = [
    x - lerp(0.7 * c.half, c.up, g),
    x + lerp(0.8 * c.half, c.down, g),
  ];
  const neck = 0.66 * c.half;
  const { top } = c;
  const thick = (c.top - c.base) * lerp(0.16, 0.3, g);
  const sheet = (k: number, up: number): Path =>
    P.smooth(
      [
        [l, top - 0.36 * thick],
        [lerp(l, x, 0.05), top - 0.16 * thick],
        [lerp(l, x, 0.2), top - 0.05 * thick + 0.4 * up],
        [lerp(l, x, 0.5), top - 0.03 * thick + up],
        [x, top + up],
        [lerp(x, r, 0.35), top - 0.02 * thick + up],
        [lerp(x, r, 0.72), top - 0.07 * thick],
        [r, top - 0.16 * thick],
        [lerp(x, r, 0.8), top - 0.2 * thick - 0.13 * k * thick],
        [lerp(x, r, 0.55), top - 0.24 * thick - 0.34 * k * thick],
        [lerp(x, r, 0.32), top - 0.28 * thick - 0.62 * k * thick],
        [x + 1.25 * neck, top - 0.32 * thick - 0.95 * k * thick],
        [x + 0.9 * neck, top - 0.34 * thick - 1.3 * k * thick],
        [x - 0.9 * neck, top - 0.34 * thick - 1.25 * k * thick],
        [x - 1.3 * neck, top - 0.34 * thick - 0.85 * k * thick],
        [lerp(l, x, 0.34), top - 0.38 * thick - 0.52 * k * thick],
        [lerp(l, x, 0.08), top - 0.42 * thick - 0.3 * k * thick],
      ],
      true,
    );
  const faded = (a: string, b: string, c2: string): Gradient =>
    linear(
      [l, 0],
      [r, 0],
      [
        [0, `${a}b0`],
        [0.06, `${a}ff`],
        [0.4, `${b}ff`],
        [0.66, `${c2}ff`],
        [1, `${c2}00`],
      ],
    );
  const streaks = (n: number, salt: number, low: number, high: number): Path =>
    Array.from({ length: n }, (_, i) => {
      const end = i % 3 === 0 ? l : r;
      const a = lerp(x, end, 0.22 + 0.45 * hashed(i, salt));
      const b = lerp(x, end, 0.85 + 0.27 * hashed(i, salt + 1));
      const u = (a + b) / 2;
      const fall = Math.abs((u - x) / (end - x));
      const y =
        top -
        thick * lerp(low, high, hashed(i, salt + 2)) * (1 - 0.5 * fall) -
        0.12 * thick;
      const h = thick * (0.02 + 0.035 * hashed(i, salt + 3));
      return P.smooth(
        [
          [a, y - h],
          [lerp(a, b, 0.4), y + h],
          [b, y + 0.6 * h],
          [lerp(a, b, 0.5), y - h],
        ],
        true,
      );
    }).flat();
  const wide = (color: string, a: string): Gradient =>
    linear(
      [l - 0.14 * (x - l), 0],
      [r + 0.14 * (r - x), 0],
      [
        [0, `${color}00`],
        [0.18, `${color}${a}`],
        [0.72, `${color}${a}`],
        [1, `${color}00`],
      ],
    );
  // Its upwind end is crisp: billows that push out against the wind.
  const knuckles: Lump[] = (
    c.every === 4 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5, 6]
  ).map((k) => {
    const t = k / 6;
    const size =
      thick *
      (0.15 + 0.1 * hashed(k, 91)) *
      (c.every === 4 ? 1.5 : 1) *
      lerp(0.05, 1, ramp(g, 0.2, 0.9));
    return [
      lerp(l, x, 0.02 + 0.5 * t * t + 0.05 * hashed(k, 92)),
      top - thick * (0.3 + 0.36 * t + 0.08 * hashed(k, 93)),
      1.25 * size,
      size,
      6,
      700 + k,
    ];
  });
  const crisp = (
    [
      [1, 3],
      [0.84, 2],
      [0.6, 1],
      [0.34, 0],
    ] as const
  ).map(([k, h]) =>
    filled(
      knuckles.map(([kx, ky, rx, ry, n, sd]) =>
        billow(
          [kx + LIT[0] * (1 - k) * rx, ky + LIT[1] * (1 - k) * ry],
          k * rx,
          k * ry,
          n,
          sd,
        ),
      ),
      toneAt(0.1)[h],
      `knuckles${h}`,
    ),
  );
  // It comes out of the towers little by little.
  const u = ramp(g, 0.02, 0.45);
  return [
    group({ key: "anvil", ...(u >= 1 ? {} : { opacity: u }) }, [
      filled(sheet(1, 0), faded("#a9b9ca", "#94a5b8", "#8fa1b5"), "anvilUnder"),
      filled(
        sheet(0.6, 0),
        faded("#cdd8e2", "#c2cedb", "#b7c5d3"),
        "anvilBody",
      ),
      ...crisp,
      filled(
        sheet(0.16, 0),
        faded("#f4f6f7", "#f7f8f8", "#e6ecf1"),
        "anvilLight",
      ),
      filled(
        sheet(-0.22, 0.01),
        faded("#fffdf6", "#fffdf6", "#f7f8f7"),
        "anvilTop",
      ),
      ...(c.every === 4
        ? []
        : [
            filled(streaks(10, 41, 0.3, 0.75), wide("#8798ac", "70"), "fibers"),
            filled(streaks(12, 61, 0.0, 0.5), wide("#fdfcf8", "c8"), "streaks"),
          ]),
    ]),
  ];
};
/** What lies on the cloud and only there: the dark of its flat foot, and a turning storm's bands. */
const shadeOn = (
  c: Thunderhead,
  ids: readonly number[],
  seed: number,
): Element[] => {
  const tall = c.top - c.base;
  const loops: Path = ids.flatMap((i) => {
    const [x, y, rx, ry, n, s] = lumpsOf(c, i, seed).lumps[0]!;
    return [billow([x, y], rx, ry, n, s)];
  });
  const fresh = clamp(1 - 1.5 * ((c.worn ?? 0) - 0.3));
  return [
    group({ key: "shade", clip: loops }, [
      ...bandsOf(c),
      ...(fresh <= 0.02
        ? []
        : [
            puff(
              [
                boxed([
                  c.x - 2 * c.half,
                  c.base - 0.4 * (c.worn ?? 0),
                  c.x + 2 * c.half,
                  c.base + 0.3 * tall,
                ]),
              ],
              linear(
                [0, c.base],
                [0, c.base + 0.3 * tall],
                [
                  [0, "#455365ff"],
                  [0.16, "#4f5e72d8"],
                  [0.5, "#5f708470"],
                  [1, "#6f819600"],
                ],
              ),
              { key: "darkFoot", opacity: fresh },
            ),
          ]),
    ]),
    // Scraps of cloud torn from the foot, just under it.
    ...(c.every === 4 || fresh <= 0.02
      ? []
      : [
          filled(
            [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => {
              const end = k === 0 || k === 7;
              const x =
                c.x +
                c.half * (-0.91 + 0.26 * k + 0.06 * hashed(k, seed + 300));
              const w =
                c.half * (end ? 0.13 : 0.18 + 0.12 * hashed(k, seed + 301));
              const h = 0.03 + 0.05 * hashed(k, seed + 302);
              return P.smooth(
                [
                  [x - w, c.base + 0.03],
                  [x - 0.3 * w, c.base - h],
                  [x + 0.4 * w, c.base - 0.7 * h],
                  [x + w, c.base + 0.03],
                  [x, c.base + 0.06],
                ],
                true,
              );
            }),
            "#4b5a6d",
            "scud",
            { opacity: fresh },
          ),
        ]),
  ];
};
/** Bands worn smooth around a turning storm, as on a barber's pole. */
const bandsOf = (c: Thunderhead): Element[] => {
  const t = c.twist ?? 0;
  if (t <= 0.02) {
    return [];
  }
  const tall = c.top - c.base;
  return [0, 1, 2, 3].map((j) => {
    const y = c.base + (0.1 + 0.135 * j) * tall;
    const mid = c.x + 0.05 * j * c.half;
    const w = c.half * (1.06 - 0.06 * j);
    const h = 0.032 * tall;
    return filled(
      P.smooth(
        [
          [mid - w, y + 0.13 * tall],
          [mid - 0.55 * w, y + 0.03 * tall + h],
          [mid, y - 0.01 * tall + h],
          [mid + 0.6 * w, y + 0.01 * tall + h],
          [mid + w, y + 0.07 * tall],
          [mid + 0.6 * w, y - 0.005 * tall - h],
          [mid, y - 0.03 * tall - h],
          [mid - 0.55 * w, y + 0.01 * tall - h],
        ],
        true,
      ),
      linear(
        [mid - w, 0],
        [mid + w, 0],
        [
          [0, "#56667a00"],
          [0.22, "#56667a78"],
          [0.6, "#4c5b6e98"],
          [1, "#4c5b6e00"],
        ],
      ),
      `band${j}`,
      { opacity: t },
    );
  });
};
/** The lowered cloud under a turning storm, which a funnel comes from. */
const wallOf = (c: Thunderhead): Element[] => {
  const t = c.twist ?? 0;
  if (t <= 0.02) {
    return [];
  }
  const y = c.base;
  const d = 0.135 * (c.top - c.base) * t;
  const w = 0.5 * c.half;
  return [
    filled(
      P.smooth(
        [
          [c.x - 1.5 * w, y + 0.5 * d],
          [c.x - 1.02 * w, y - 0.3 * d],
          [c.x - 0.8 * w, y - 0.86 * d],
          [c.x - 0.42 * w, y - d],
          [c.x - 0.1 * w, y - 0.92 * d],
          [c.x + 0.32 * w, y - 1.04 * d],
          [c.x + 0.74 * w, y - 0.84 * d],
          [c.x + 0.94 * w, y - 0.34 * d],
          [c.x + 1.45 * w, y + 0.5 * d],
        ],
        true,
      ),
      linear(
        [c.x - w, 0],
        [c.x + w, 0],
        [
          [0, "#6f8094"],
          [0.45, "#56667a"],
          [1, "#435164"],
        ],
      ),
      "wallCloud",
      t >= 0.3 ? {} : { opacity: ramp(t, 0.02, 0.3) },
    ),
  ];
};
/** A thunderhead, back to front: its towers' tops, the anvil they spread into, the towers before it, and its foot. */
export const thunderhead = (
  key: string,
  c: Thunderhead,
  seed = 0,
  sheet: readonly Element[] = anvilOf(c),
): Element[] => {
  const mine = MASSES.map((m, i) => [m, i] as const).filter(
    ([, i]) => i % (c.every ?? 1) === (c.every === 4 ? 1 : 0),
  );
  const towers = (name: string, pick: (up: number) => boolean): Element =>
    group(
      {
        key: name,
        clip: [
          c.x - 12,
          c.base - 0.4 * (c.worn ?? 0),
          c.x + 12,
          c.top + 3,
        ] as const,
      },
      mine
        .filter(([[, up]]) => pick(up))
        .flatMap(([, i]) => massOf(c, i, seed)),
    );
  return [
    group({ key }, [
      ...wallOf(c),
      towers("highTowers", (up) => up > 0.75),
      ...sheet,
      towers("towers", (up) => up <= 0.75),
      ...shadeOn(
        c,
        mine.filter(([[, up]]) => up <= 0.75).map(([, i]) => i),
        seed,
      ),
    ]),
  ];
};

// ----- A hurricane ----------------------------------------------------------------------------------------

/** How tightly a hurricane's bands are wound: a true spiral, which crosses every circle at one angle. */
export const WOUND = 0.17;
/** A point on a band: how far out it starts, where, and how far along it is, in radians. */
export const onBand = (
  way: 1 | -1,
  start: number,
  turn: number,
  along: number,
): Vec => {
  const far = start * exp(WOUND * along);
  const a = way * (turn - along);
  return [far * cos(a), far * sin(a)];
};
/** Where the haze around a hurricane ends, against `size`. */
export const FAINTEST = 1.1;
/** A hurricane from above, `size` from its middle to its edge, turning counterclockwise, or the other way. */
export const fromAboveAt = (
  key: string,
  [x, y]: Vec,
  size: number,
  way: 1 | -1,
): Element[] => {
  const band = (
    start: number,
    turn: number,
    long: number,
    wide: number,
    [dx, dy]: Vec = [0, 0],
  ): Path => {
    const n = Math.max(4, Math.round(long * 3.4));
    const edge = (side: number): Vec[] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n;
        const u = side * wide * (0.04 + sin(Math.PI * t));
        const [px, py] = onBand(way, start, turn, long * t);
        const far = Math.hypot(px, py);
        return [
          x + size * (px * (1 + u / far) + dx),
          y + size * (py * (1 + u / far) + dy),
        ];
      });
    return P.smooth([...edge(1), ...edge(-1).toReversed()], true);
  };
  /** Bands from so far out to so far out. */
  const wound = (
    n: number,
    salt: number,
    near: number,
    away: number,
    wide: number,
  ): readonly (readonly [number, number, number, number])[] =>
    Array.from(
      { length: n },
      (_, i) =>
        [
          lerp(near, away, (i + hashed(i, salt)) / n),
          TAU * hashed(i, salt + 1),
          lerp(1.2, 2.5, hashed(i, salt + 2)),
          wide * lerp(0.5, 1.25, hashed(i, salt + 3)),
        ] as const,
    );
  const layer = (name: string, all: ReturnType<typeof wound>): Element[] => [
    filled(
      all.flatMap(([a, b, c, w]) => band(a, b, c, w, [0.012, -0.016])),
      "#a3b7c8",
      `${name}Shade`,
    ),
    filled(
      all.flatMap(([a, b, c, w]) => band(a, b, c, 0.86 * w)),
      "#e2e9ef",
      `${name}Mid`,
    ),
    filled(
      all.flatMap(([a, b, c, w]) =>
        band(a, b + 0.05, 0.84 * c, 0.46 * w, [-0.006, 0.008]),
      ),
      "#fdfdfb",
      `${name}Lit`,
    ),
  ];
  const spot = (r: number, fill: Paint, name: string): Element =>
    filled(P.circle(x, y, r * size), fill, name);
  const wisps: Path = Array.from({ length: 30 }, (_, i) =>
    band(
      lerp(0.72, 0.92, hashed(i, 801)),
      TAU * hashed(i, 802),
      lerp(0.5, 1.1, hashed(i, 803)),
      0.006 + 0.012 * hashed(i, 804),
    ),
  ).flat();
  return [
    group({ key }, [
      spot(
        FAINTEST,
        radial([x, y], FAINTEST * size, [
          [0, "#f2f5f8ff"],
          [0.55, "#e6ecf1f8"],
          [0.76, "#dce5ecc8"],
          [0.9, "#dce5ec48"],
          [1, "#dce5ec00"],
        ]),
        "veil",
      ),
      filled(wisps, "#ffffff90", "wisps"),
      ...layer("outer", wound(20, 811, 0.5, 0.72, 0.05)),
      ...layer("middle", wound(20, 821, 0.33, 0.56, 0.055)),
      ...layer("inner", wound(14, 831, 0.17, 0.36, 0.05)),
      spot(
        0.25,
        radial([x, y], 0.25 * size, [
          [0, "#ffffff"],
          [0.58, "#ffffff"],
          [0.8, "#f1f5f7e0"],
          [1, "#e6edf200"],
        ]),
        "eyewallFromAbove",
      ),
      spot(
        0.095,
        radial([x - 0.018 * size, y + 0.018 * size], 0.1 * size, [
          [0, "#2c5f88"],
          [0.6, "#3a6d95"],
          [0.84, "#8eaac0"],
          [1, "#dbe5ec"],
        ]),
        "eyeFromAbove",
      ),
    ]),
  ];
};
/** The one sheet of high cloud a hurricane's air goes out in, from the top of its eyewall, on one side. */
export const outflow = (
  key: string,
  side: 1 | -1,
  near: number,
  away: number,
  top: number,
  thick: number,
): Element[] => {
  const at = (t: number, y: number): Vec => [
    side * lerp(near, away, t),
    top - y * thick,
  ];
  const faded = (c: string, a = "ff"): Gradient =>
    linear(
      [side * near, 0],
      [side * away, 0],
      [
        [0, `${c}00`],
        [0.1, `${c}${a}`],
        [0.6, `${c}${a}`],
        [1, `${c}00`],
      ],
    );
  const sheet = (k: number): Path =>
    P.smooth(
      [
        at(0, 0.3),
        at(0.08, 0.04),
        at(0.3, 0),
        at(0.65, 0.1),
        at(1, 0.3),
        at(0.7, 0.34 + 0.16 * k),
        at(0.4, 0.4 + 0.34 * k),
        at(0.22, 0.44 + 0.6 * k),
        at(0.1, 0.46 + 0.85 * k),
      ],
      true,
    );
  const streaks: Path = Array.from({ length: 9 }, (_, i) => {
    const a = 0.3 + 0.35 * hashed(i, 901);
    const b = 0.85 + 0.22 * hashed(i, 902);
    const y = 0.1 + 0.4 * hashed(i, 903);
    const h = 0.03 + 0.04 * hashed(i, 904);
    return P.smooth(
      [
        at(a, y),
        at((a + b) / 2, y - h),
        at(b, y + 0.05),
        at((a + b) / 2, y + h),
      ],
      true,
    );
  }).flat();
  return [
    group({ key }, [
      filled(sheet(1), faded("#98a9bb"), "under"),
      filled(sheet(0.5), faded("#cdd8e2"), "body"),
      filled(sheet(-0.25), faded("#fdfcf8"), "lit"),
      filled(streaks, faded("#ffffff", "b0"), "fibers"),
    ]),
  ];
};

// ----- The sky, the ground and the rain -------------------------------------------------------------------

type Box4 = readonly [number, number, number, number];
const boxed = ([x0, y0, x1, y1]: Box4): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** A sky, paler toward the horizon. */
export const openSky = (at: Box4): Element =>
  puff(
    [boxed(at)],
    linear(
      [0, at[3]],
      [0, at[1]],
      [
        [0, "#8db2d1"],
        [0.55, "#b4cddf"],
        [1, "#e1e8e6"],
      ],
    ),
    { key: "sky" },
  );
/** The gloom under a storm: how dark, and where its middle is. */
export const gloom = (
  at: Box4,
  [x, y]: Vec,
  wide: number,
  dark: number,
): Element[] =>
  dark <= 0.02
    ? []
    : [
        puff(
          [boxed(at)],
          radial([x, y], wide, [
            [0, "#5b7186b8"],
            [0.45, "#64798d80"],
            [1, "#6b819500"],
          ]),
          { key: "gloom", opacity: dark },
        ),
      ];
/** Far hills along the horizon, and the ground before them. */
export const country = ([x0, y0, x1, y1]: Box4): Element[] => {
  const n = 24;
  const hills = Array.from({ length: n + 1 }, (_, i): Vec => [
    lerp(x0, x1, i / n),
    y1 + 0.05 + 0.07 * hashed(i, 501) + 0.05 * sin(i * 0.9),
  ]);
  return [
    puff([[[x0, y1 - 0.02], ...hills, [x1, y1 - 0.02]]], "#8ea59c", {
      key: "hills",
    }),
    puff(
      [boxed([x0, y0, x1, y1])],
      linear(
        [0, y1],
        [0, y0],
        [
          [0, "#93aa72"],
          [1, "#708c55"],
        ],
      ),
      { key: "ground" },
    ),
  ];
};
/** Rain as a curtain from a cloud to the ground, its edges fading. */
export const curtain = (
  key: string,
  x0: number,
  x1: number,
  top: number,
  foot: number,
  slant: number,
  much: number,
): Element[] => {
  if (much <= 0.02) {
    return [];
  }
  const tall = top - foot;
  const long = tall * tall + slant * slant;
  // Across the rain and not along it, so that a strand fades at its sides.
  const across = (w: number, a: number): Vec => [
    a + (w * tall * tall) / long,
    top + (w * tall * slant) / long,
  ];
  const sheet = (
    a: number,
    b: number,
    color: string,
    k: string,
    strong: string,
  ): Element =>
    puff(
      [
        [
          [a, top],
          [b, top],
          [b + slant, foot],
          [a + slant, foot],
        ],
      ],
      linear([a, top], across(b - a, a), [
        [0, `${color}00`],
        [0.3, `${color}${strong}`],
        [0.7, `${color}${strong}`],
        [1, `${color}00`],
      ]),
      { key: k },
    );
  const w = x1 - x0;
  return [
    group({ key, ...(much >= 1 ? {} : { opacity: much }) }, [
      sheet(x0, x1, "#6b8399", "veil", "a8"),
      ...Array.from({ length: 13 }, (_, i) => {
        const a = x0 + w * (0.08 + 0.06 * i + 0.05 * hashed(i, 71));
        return sheet(
          a,
          a + w * (0.05 + 0.09 * hashed(i, 72)),
          i % 3 === 0 ? "#cfdbe4" : "#48617a",
          `strand${i}`,
          i % 3 === 0 ? "38" : "4c",
        );
      }),
    ]),
  ];
};
