/**
 * Galaxies, as Cosmos draws them (cosmos.ts): built star by star in three
 * dimensions from measured shapes, then seen from any side. The Milky
 * Way's arms, bar and disk are in their measured places, so that the same
 * stars make the disk from above, the thin line from the side, and the
 * band across our sky.
 */

import { dots } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import { plate } from "./force-art.ts";
import type { Vec } from "./geometry.ts";
import { radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
const BEHIND = { container: false } as const;
type Spot3 = readonly [x: number, y: number, z: number, r: number];

/** A length to a thousandth, which is finer than any eye: thousands of stars weigh less so. */
export const fine = (v: number): number => Math.round(1000 * v) / 1000;
/** A bell curve around 0, 1 wide, from two fixed rolls. */
const bell = (i: number, seed: number): number =>
  Math.sqrt(-2 * libm.log(1 - 0.9999 * hashed(i, seed))) *
  libm.cos(TAU * hashed(i, seed + 1));

// ----- A galaxy's plan ----------------------------------------------------------------------------------

/** An arm, as points from inside out on the disk, and how thick it is there. */
export interface Arm {
  readonly line: readonly Vec[];
  readonly wide: number;
  /** How bright, beside the others. */
  readonly much: number;
}
export interface Galaxy {
  readonly seed: number;
  /** How far its disk reaches, in the same measure as its arms, and the length over which it thins out. */
  readonly reach: number;
  readonly thins: number;
  /** How thick its disk is. */
  readonly thick: number;
  readonly arms: readonly Arm[];
  readonly bar?: { readonly half: number; readonly turn: number };
  /** Its round middle, and how flat that is. */
  readonly bulge: number;
  readonly round: number;
  /** How dark its lanes of dust are, 1 if not said. */
  readonly dust?: number;
  /** How many of its stars are drawn: in the disk, the arms and the middle. */
  readonly stars: readonly [disk: number, arms: number, middle: number];
}
/** An arm that winds like a shell, from one turn to another, in degrees, each so much farther out. */
export const winding = (
  from: number,
  to: number,
  start: number,
  pitch: number,
  n = 60,
): Vec[] => {
  const k = libm.tan(pitch * RAD) * RAD;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const turned = lerp(from, to, i / n);
    const r = start * libm.exp(k * Math.abs(turned - from));
    return [r * libm.cos(turned * RAD), r * libm.sin(turned * RAD)];
  });
};

/**
 * The Milky Way's arms as measured by Reid and others (2019): each bends
 * at one place, so far out, and winds by one pitch on either side of it.
 * `seen` is where stars were measured, in degrees around from the Sun,
 * the way the galaxy turns.
 */
export const ARMS = [
  {
    name: "Norma and Outer",
    bend: 18,
    out: 4.46,
    before: 9.1,
    after: 19.5,
    seen: [5, 54],
    ends: [-365, 50],
  },
  {
    name: "Scutum-Centaurus",
    bend: 23,
    out: 4.91,
    before: 14.1,
    after: 12.1,
    seen: [0, 104],
    ends: [-250, 104],
  },
  {
    name: "Sagittarius-Carina",
    bend: 24,
    out: 6.04,
    before: 14,
    after: 1,
    seen: [2, 97],
    ends: [-165, 150],
  },
  {
    name: "Local",
    bend: 9,
    out: 8.26,
    before: 11.4,
    after: 11.4,
    seen: [-8, 34],
    ends: [-22, 48],
  },
  {
    name: "Perseus",
    bend: 40,
    out: 8.87,
    before: 10.3,
    after: 8.7,
    seen: [-23, 115],
    ends: [-120, 330],
  },
] as const;
/** How far the Sun is from the middle, in kiloparsecs (the same paper). */
export const SUN_OUT = 8.15;
/** Where a place is on the disk seen from the north, the Sun straight below the middle: `turned` degrees around from it, clockwise. */
export const placed = (out: number, turned: number): Vec => [
  -out * libm.sin(turned * RAD),
  -out * libm.cos(turned * RAD),
];
const armAt = (a: (typeof ARMS)[number], turned: number): number => {
  const pitch = turned <= a.bend ? a.before : a.after;
  return a.out * libm.exp(-(turned - a.bend) * RAD * libm.tan(pitch * RAD));
};
export const armLine = (
  a: (typeof ARMS)[number],
  from: number = a.ends[0],
  to: number = a.ends[1],
  n = 90,
): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const turned = lerp(to, from, i / n);
    return placed(armAt(a, turned), turned);
  });
/** An arm with its edges a little uneven, as real ones are, by less than it is wide. */
const wandering = (line: readonly Vec[], by: number, seed: number): Vec[] =>
  line.map(([x, y], i): Vec => {
    const d = Math.hypot(x, y) || 1;
    const off =
      by *
      (libm.sin(0.31 * i + TAU * hashed(1, seed)) +
        0.6 * libm.sin(0.83 * i + TAU * hashed(2, seed)) +
        0.35 * libm.sin(1.9 * i + TAU * hashed(3, seed)));
    return [x * (1 + off / d), y * (1 + off / d)];
  });
/** The Milky Way, in kiloparsecs: its bar is 5 on either side of the middle and turned 30 degrees from our view of it (Bland-Hawthorn and Gerhard 2016). */
export const MILKY_WAY: Galaxy = {
  seed: 900,
  reach: 16,
  thins: 3.6,
  thick: 0.3,
  arms: ARMS.map((a, i) => ({
    line: wandering(armLine(a), 0.11, 905 + i),
    wide: a.name === "Local" ? 0.5 : 0.62,
    much: a.name === "Local" ? 0.5 : 1,
  })),
  bar: { half: 5, turn: 60 },
  bulge: 1.9,
  round: 0.7,
  stars: [1300, 1900, 460],
};

// ----- Its stars ----------------------------------------------------------------------------------------

export interface Stars {
  readonly old: readonly Spot3[];
  readonly pale: readonly Spot3[];
  readonly blue: readonly Spot3[];
  readonly pink: readonly Spot3[];
  readonly gold: readonly Spot3[];
}
const made = new Map<Galaxy, Stars>();
/** Every star of a galaxy that is drawn, in its own measure: placed once, by fixed rolls. */
export function starsOf(g: Galaxy): Stars {
  const had = made.get(g);
  if (had !== undefined) {
    return had;
  }
  const { seed: s, reach, thins, thick } = g;
  const size = (i: number, k: number): number =>
    reach * (0.0013 + 0.0036 * libm.pow(hashed(i, s + k), 6));
  const disk = Array.from({ length: g.stars[0] }, (_, i): Spot3 => {
    // An exponential disk: the sum of two rolls falls off as it should.
    const r = Math.min(
      reach * 1.04,
      -thins *
        libm.log(
          (1 - 0.999 * hashed(i, s + 1)) * (1 - 0.999 * hashed(i, s + 2)),
        ) *
        0.82,
    );
    const a = TAU * hashed(i, s + 3);
    return [
      r * libm.cos(a),
      r * libm.sin(a),
      thick * 1.1 * bell(i, s + 4),
      size(i, 6),
    ];
  });
  const total = g.arms.reduce((n, a) => n + a.much, 0) || 1;
  const along = g.arms.flatMap((a, k) =>
    Array.from(
      { length: Math.round((g.stars[1] * a.much) / total) },
      (_, i): Spot3 => {
        const n = i + 997 * k;
        const u = libm.pow(hashed(n, s + 10), 0.85) * (a.line.length - 1.001);
        const j = Math.floor(u);
        const [p, q] = [a.line[j]!, a.line[j + 1]!];
        // Near one of a few knots, as stars are born together.
        const spread =
          a.wide *
          (0.5 + 0.5 * (j / a.line.length)) *
          (hashed(j, s + 16) < 0.4 ? 0.45 : 1);
        return [
          lerp(p[0], q[0], u - j) + spread * bell(n, s + 11),
          lerp(p[1], q[1], u - j) + spread * bell(n, s + 13),
          0.45 * thick * bell(n, s + 15),
          size(n, 17),
        ];
      },
    ),
  );
  const middle = Array.from({ length: g.stars[2] }, (_, i): Spot3 => {
    const bar = g.bar;
    const r = g.bulge * 0.62 * Math.abs(bell(i, s + 20));
    const a = TAU * hashed(i, s + 22);
    const up = 2 * hashed(i, s + 23) - 1;
    const flat = Math.sqrt(1 - up * up);
    const [x, y, z] = [
      r * flat * libm.cos(a),
      r * flat * libm.sin(a),
      r * up * g.round,
    ];
    if (bar === undefined || i % 5 < 2) {
      return [x, y, z, size(i, 24)];
    }
    const along_ = bar.half * (2 * hashed(i, s + 25) - 1);
    const off = bar.half * 0.13 * bell(i, s + 26);
    const [c, d] = [libm.cos(bar.turn * RAD), libm.sin(bar.turn * RAD)];
    return [
      along_ * c - off * d,
      along_ * d + off * c,
      0.2 * bar.half * 0.35 * bell(i, s + 28),
      size(i, 24),
    ];
  });
  const stars: Stars = {
    old: disk.filter((_, i) => i % 3 !== 0),
    pale: [
      ...disk.filter((_, i) => i % 3 === 0),
      ...along.filter((_, i) => i % 5 < 2),
    ],
    blue: along.filter((_, i) => i % 5 >= 2 && i % 23 !== 7),
    pink: along
      .filter((_, i) => i % 23 === 7)
      .map(([x, y, z, r]): Spot3 => [x, y, 0.4 * z, 0.9 * r + 0.0024 * reach]),
    gold: middle,
  };
  made.set(g, stars);
  return stars;
}

// ----- Seen from a side ----------------------------------------------------------------------------------

/** A star as three corners, so that thousands stay light to draw. */
export const tiny = (x: number, y: number, r: number): P.Path =>
  P.polyline(
    [
      [fine(x - r), fine(y - 0.58 * r)],
      [fine(x + r), fine(y - 0.58 * r)],
      [fine(x), fine(y + 1.15 * r)],
    ],
    true,
  );
/** Stars as one shape: round where that would show, and of three corners where it wouldn't. */
const specks = (
  key: string,
  at: readonly (readonly [number, number, number])[],
  fill: string,
  opacity = 1,
): Element =>
  path(
    at.flatMap(([x, y, r]) =>
      r > 0.016 ? P.circle(fine(x), fine(y), fine(0.85 * r)) : tiny(x, y, r),
    ),
    { key, fill, stroke: null, opacity, ...BEHIND },
  );
/** A strip around a line, `wide` to each side and thinner at its ends, its edge uneven by `rough`. */
const strip = (
  line: readonly Vec[],
  wide: number,
  off = 0,
  rough = 0,
  seed = 0,
): Vec[] => {
  const n = line.length;
  const side = (s: 1 | -1): Vec[] =>
    line.map(([x, y], i): Vec => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(n - 1, i + 1)]!;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const u = i / (n - 1);
      const ends = Math.sqrt(clamp(Math.min(u, 1 - u) * 6));
      const w =
        off +
        s *
          wide *
          ends *
          (1 + rough * (2 * hashed(i + (s + 1) * 200, seed) - 1));
      return [x - ((b[1] - a[1]) / d) * w, y + ((b[0] - a[0]) / d) * w];
    });
  return [...side(1), ...side(-1).toReversed()];
};
/** The layers of an arm's glow, widest first: how wide, how strong and what color. Each is faint, so together they have no edge. */
const ARM_LAYERS = [
  [2.3, 0.07, "#8ea6dc"],
  [1.9, 0.08, "#8ea6dc"],
  [1.5, 0.1, "#93abe2"],
  [1.15, 0.12, "#9db4ea"],
  [0.85, 0.14, "#aabff0"],
  [0.58, 0.16, "#bccdf5"],
  [0.34, 0.18, "#d3defa"],
  [0.15, 0.2, "#eef3ff"],
] as const;
/** A color at a strength from 0 to 1. */
const withStrength = (color: string, much: number): string =>
  `${color.slice(0, 7)}${Math.round(255 * clamp(much))
    .toString(16)
    .padStart(2, "0")}`;
/** Clouds of young stars along the arms, as soft patches of light. */
const clouds = (g: Galaxy, k: number, share: number): Element[] => {
  const n = Math.round(54 * Math.min(1, 1.6 * share));
  const lit = g.arms.filter((a) => a.much > 0);
  return Array.from({ length: n }, (_, i): Element => {
    const a = lit[i % lit.length]!;
    const u = 0.04 + 0.9 * hashed(i, g.seed + 70);
    const at = a.line[Math.floor(u * (a.line.length - 1))]!;
    const off = 0.45 * a.wide;
    const r = k * a.wide * (0.5 + 1.1 * hashed(i, g.seed + 71));
    const [x, y] = [
      k * (at[0] + off * bell(i, g.seed + 72)),
      k * (at[1] + off * bell(i, g.seed + 74)),
    ];
    const much = (0.5 - 0.34 * u) * (0.5 + 0.5 * hashed(i, g.seed + 76));
    const color = i % 7 === 3 ? "#f3a9c2" : i % 3 === 0 ? "#dfe8ff" : "#a9c4ff";
    return path(P.circle(x, y, r), {
      key: `cloud${i}`,
      fill: radial([x, y], r, [
        [0, withStrength(color, much)],
        [0.45, withStrength(color, 0.42 * much)],
        [1, withStrength(color, 0)],
      ]),
      stroke: null,
      ...BEHIND,
    });
  });
};
/** Lanes of dust on the inner side of each arm, in broken lengths of uneven width. */
const lanes = (g: Galaxy, wide: number): Vec[][] =>
  g.arms.flatMap((a, k) => {
    const n = a.line.length - 1;
    const pieces = 9;
    return Array.from({ length: pieces }, (_, i) => {
      const roll = (m: number): number => hashed(i + 31 * k, g.seed + 80 + m);
      const from = Math.floor(((i + 0.5 * roll(0)) / pieces) * n);
      const to = Math.min(
        n,
        from + 4 + Math.round(roll(1) * (n / pieces) * 1.3),
      );
      const line = a.line.slice(from, to + 1);
      return line.length < 4
        ? []
        : strip(
            line,
            wide * a.wide * (0.6 + 0.8 * roll(2)),
            -(0.45 + 0.35 * roll(3)) * a.wide,
            0.2,
            g.seed + 90 + i + 31 * k,
          );
    }).filter((l) => l.length > 0);
  });
export interface Seen {
  /** Where its middle is, and how long its reach is there. */
  readonly at: Vec;
  readonly size: number;
  /** Degrees from seen from above, 0, to seen from the side, 90. */
  readonly tilt?: number;
  /** Degrees the disk is turned about its own middle, before it is tilted. */
  readonly spin?: number;
  /** Degrees its picture is turned. */
  readonly turn?: number;
  /** What part of its stars to draw, for a small one. */
  readonly share?: number;
  /** How much larger than true each star is drawn, for a small one. */
  readonly bold?: number;
}
const LOOKS = {
  haze: "#8ea6dc",
  arm: "#a9c1f2",
  warm: "#ffd9a0",
  core: "#fff1d0",
  old: "#e8c79a",
  pale: "#dfe6f6",
  blue: "#a8c6ff",
  pink: "#f58aa8",
  gold: "#ffdca8",
  dust: "#160f12",
} as const;
/** A galaxy as it looks from there. */
export const galaxy = (
  key: string,
  g: Galaxy,
  { at, size, tilt = 0, spin = 0, turn = 0, share = 1, bold = 1 }: Seen,
): Element => {
  const k = size / g.reach;
  const [c, s] = [libm.cos(tilt * RAD), libm.sin(tilt * RAD)];
  const [cs, ss] = [libm.cos(spin * RAD), libm.sin(spin * RAD)];
  const seen = (all: readonly Spot3[]) =>
    all
      .filter((_, i) => share >= 1 || hashed(i, g.seed + 50) < share)
      .map(
        ([x, y, z, r]) =>
          [
            k * (x * cs - y * ss),
            k * ((x * ss + y * cs) * c + z * s),
            k * r * bold,
          ] as const,
      );
  const all = starsOf(g);
  const thin = Math.max(0.055, c);
  const glow = (
    name: string,
    r: number,
    up: number,
    stops: readonly (readonly [number, string])[],
  ): Element =>
    group({ key: name, scale: [1, up] }, [
      path(P.circle(0, 0, r), {
        key: "glow",
        fill: radial([0, 0], r, stops),
        stroke: null,
        ...BEHIND,
      }),
    ]);
  // On the disk itself, which is then drawn tilted.
  const tilted = (name: string, els: Element[]): Element =>
    group({ key: name, scale: [1, thin] }, [
      group({ key: "spun", rotate: spin }, els),
    ]);
  // A small one needs fewer points and layers.
  const coarse = size < 0.5 ? 5 : size < 1.6 ? 3 : 1;
  const arms = (wide: number): Vec[][] =>
    g.arms
      .filter((a) => a.much > 0)
      .map((a) =>
        strip(
          a.line.filter((_, i) => i % coarse === 0 || i === a.line.length - 1),
          wide * a.wide,
        ).map(([x, y]): Vec => [fine(k * x), fine(k * y)]),
      );
  /** Bright near the middle and gone at the rim. */
  const dimming = (color: string, much: number) =>
    radial([0, 0], 1.02 * size, [
      [0, withStrength(color, much)],
      [0.45, withStrength(color, 0.8 * much)],
      [0.8, withStrength(color, 0.38 * much)],
      [1, withStrength(color, 0)],
    ]);
  const middle = Math.max(g.round * s + c, 0.3);
  return group({ key, at: [...at], rotate: turn }, [
    glow("haze", 1.18 * size, thin + 0.05 * s, [
      [0, "#9fb0dc66"],
      [0.45, "#8298d038"],
      [1, "#7088c400"],
    ]),
    glow("disk", 0.86 * size, thin, [
      [0, "#ffe2b4aa"],
      [0.3, "#c9c4d866"],
      [0.7, "#8da4de38"],
      [1, "#7f98d800"],
    ]),
    ...(g.arms.length === 0
      ? []
      : [
          tilted("arms", [
            ...ARM_LAYERS.flatMap(([wide, much, color], i) =>
              size < 1.6 && i % 2 === 0
                ? []
                : [
                    plate(
                      `haze${i}`,
                      arms(wide),
                      dimming(color, size < 1.6 ? 1.8 * much : much),
                      BEHIND,
                    ),
                  ],
            ),
            ...clouds(g, k, share),
          ]),
        ]),
    specks("old", seen(all.old), LOOKS.old, 0.75),
    specks("pale", seen(all.pale), LOOKS.pale, 0.9),
    ...(g.arms.length === 0 || share < 0.5 || g.dust === 0
      ? []
      : [
          tilted(
            "dust",
            [
              [0.34, 0.12],
              [0.22, 0.16],
              [0.12, 0.22],
              [0.05, 0.3],
            ].map(([wide, much], i) =>
              plate(
                `lanes${i}`,
                lanes(g, wide!).map((l) =>
                  l.map(([x, y]): Vec => [fine(k * x), fine(k * y)]),
                ),
                dimming(LOOKS.dust, much! * (g.dust ?? 1)),
                BEHIND,
              ),
            ),
          ),
        ]),
    specks("blue", seen(all.blue), LOOKS.blue, 0.95),
    dots(
      seen(all.pink).map(([x, y, r]) => [x, y, 2.4 * r] as const),
      LOOKS.pink,
      { key: "pinkGlow", opacity: 0.28, ...BEHIND },
    ),
    dots(seen(all.pink), "#ffb3c6", { key: "pink", opacity: 0.95, ...BEHIND }),
    ...(g.bar === undefined
      ? []
      : [
          group({ key: "barTilted", scale: [1, Math.max(c, 0.14)] }, [
            group({ key: "bar", rotate: g.bar.turn + spin, scale: [1, 0.34] }, [
              path(P.circle(0, 0, k * g.bar.half * 1.08), {
                key: "glow",
                fill: radial([0, 0], k * g.bar.half * 1.08, [
                  [0, "#ffe9bfee"],
                  [0.5, "#ffd49a88"],
                  [0.85, "#f0bd8230"],
                  [1, "#f0bd8200"],
                ]),
                stroke: null,
                ...BEHIND,
              }),
            ]),
          ]),
        ]),
    glow("middle", k * g.bulge * 1.9, middle, [
      [0, "#fff8e8ff"],
      [0.1, "#fff0cff4"],
      [0.22, "#ffe0aabb"],
      [0.4, "#f9cc9066"],
      [0.66, "#efb87c26"],
      [1, "#eab07800"],
    ]),
    specks("gold", seen(all.gold), LOOKS.gold, 0.85),
    // From the side, the dust in the disk hides a line of it.
    ...(s > 0.985 && g.arms.length > 0
      ? [
          plate(
            "dustLine",
            [
              strip(
                Array.from({ length: 41 }, (_, i): Vec => [
                  lerp(-0.8, 0.8, i / 40) * size,
                  0,
                ]),
                0.0085 * size,
                0,
                0.3,
                g.seed + 64,
              ),
            ],
            LOOKS.dust,
            { opacity: 0.62 * clamp((s - 0.985) / 0.012), ...BEHIND },
          ),
        ]
      : []),
  ]);
};

// ----- The sky from inside it ----------------------------------------------------------------------------

/** Where a direction falls on an oval map of the whole sky, 2 wide and 1 high: degrees along the band and above it, the middle of the galaxy in the middle and longitudes running to the left. */
export const onOval = (along: number, above: number): Vec => {
  const b = above * RAD;
  let t = b;
  for (let i = 0; i < 8; i++) {
    const d = 2 + 2 * libm.cos(2 * t);
    if (d < 1e-9) {
      break;
    }
    t -= (2 * t + libm.sin(2 * t) - Math.PI * libm.sin(b)) / d;
  }
  return [(-along / 180) * libm.cos(t), 0.5 * libm.sin(t)];
};
/** The Milky Way's drawn stars as they stand in our sky: where on the oval, how near in kiloparsecs, and which kind. */
export const skyStars = (): readonly {
  readonly at: Vec;
  readonly far: number;
  readonly kind: keyof Stars;
}[] => {
  const all = starsOf(MILKY_WAY);
  return (Object.keys(all) as (keyof Stars)[]).flatMap((kind) =>
    all[kind].map(([x, y, z]) => {
      // From the Sun, straight below the middle as seen from the north.
      const [dx, dy] = [x, y + SUN_OUT];
      const flat = Math.hypot(dx, dy);
      return {
        at: onOval(libm.atan2(-dx, dy) / RAD, libm.atan2(z, flat) / RAD),
        far: Math.hypot(flat, z),
        kind,
      };
    }),
  );
};

// ----- Others, from measured shapes -----------------------------------------------------------------------

/** Two arms, or a few, from the ends of the middle outward by a measured pitch. */
const wound = (
  many: number,
  from: number,
  pitch: number,
  turned: number,
  wide: number,
  seed: number,
  first = 0,
): Arm[] =>
  Array.from({ length: many }, (_, i) => ({
    line: wandering(
      winding(
        first + (360 * i) / many,
        first + (360 * i) / many + turned * (1 - 0.18 * hashed(i, seed + 9)),
        from,
        pitch,
        80,
      ),
      0.006,
      seed + i,
    ),
    wide,
    much: 1 - 0.35 * hashed(i, seed + 8),
  }));
/**
 * Galaxies people can look up, each with its reach as 1. Spiral arms wind
 * by the pitch measured in the infrared for them (Diaz-Garcia and others
 * 2019), and how flat or round each is, and which way it is turned, is
 * from NASA's 2MASS. Where in the disk each star is, is not.
 */
export const OTHERS = {
  /** M87, a giant elliptical: all middle and no disk. */
  m87: {
    seed: 1000,
    reach: 1,
    thins: 0.2,
    thick: 0.17,
    arms: [],
    bulge: 0.56,
    round: 0.99,
    stars: [420, 0, 900],
  },
  /** NGC 5866, a lenticular seen almost from the side: a disk with no arms. */
  m102: {
    seed: 1100,
    reach: 1,
    thins: 0.3,
    thick: 0.05,
    arms: [],
    bulge: 0.3,
    round: 0.62,
    stars: [760, 0, 500],
  },
  /** M101, the Pinwheel. */
  m101: {
    seed: 1200,
    reach: 1,
    thins: 0.24,
    thick: 0.02,
    arms: wound(5, 0.13, 19.2, 300, 0.05, 1200),
    bulge: 0.11,
    round: 0.7,
    stars: [700, 1300, 160],
  },
  /** NGC 1300, a barred spiral. */
  n1300: {
    seed: 1300,
    reach: 1,
    thins: 0.22,
    thick: 0.02,
    arms: wound(2, 0.42, 14.7, 255, 0.055, 1300, 0),
    bar: { half: 0.42, turn: 0 },
    bulge: 0.14,
    round: 0.7,
    stars: [460, 900, 330],
  },
  /** NGC 4449, an irregular: one short thick patch of stars after another. */
  n4449: {
    seed: 1400,
    dust: 0,
    reach: 1,
    thins: 0.24,
    thick: 0.08,
    arms: [
      {
        line: [
          [-0.5, -0.24],
          [-0.3, -0.1],
          [-0.12, 0.02],
          [0.05, 0.16],
          [0.22, 0.34],
          [0.34, 0.46],
        ],
        wide: 0.13,
        much: 1,
      },
      {
        line: [
          [0.1, -0.3],
          [0.2, -0.16],
          [0.24, 0.0],
          [0.2, 0.14],
        ],
        wide: 0.1,
        much: 0.6,
      },
      {
        line: [
          [-0.42, 0.3],
          [-0.3, 0.34],
          [-0.18, 0.3],
        ],
        wide: 0.07,
        much: 0.35,
      },
    ],
    bulge: 0.16,
    round: 0.5,
    stars: [520, 900, 120],
  },
  /** Andromeda: M31, two long arms and a ring of young stars, close wound. */
  andromeda: {
    seed: 1500,
    dust: 0.8,
    reach: 1,
    thins: 0.24,
    thick: 0.02,
    arms: wound(4, 0.24, 8.5, 480, 0.042, 1500, 20),
    bar: { half: 0.2, turn: 35 },
    bulge: 0.13,
    round: 0.6,
    stars: [1300, 1900, 520],
  },
} as const satisfies Readonly<Record<string, Galaxy>>;
