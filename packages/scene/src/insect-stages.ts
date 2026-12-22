/**
 * An insect before it is grown, for the insects whose young look nothing
 * like them: the egg, the larva and the pupa, drawn flat from the side
 * (notebooks/assets.md, "Measured by what people ask"). Insect draws them
 * at its "stage" from what its build says of its "young", and the adult
 * after them.
 *
 * Four larvae and three pupae cover the orders: a caterpillar with true
 * legs and prolegs, a crawler on six legs (a ladybird's), a legless
 * maggot (a fly's) and a curled grub (a bee's or an ant's, fed where it
 * lies); a chrysalis hung by its tail, a pupa with its wings folded
 * outside, and a puparium, the maggot's last skin gone hard. A flea's
 * young, a bristled larva and a pupa in a cocoon of silk, lie in the
 * carpet where its eggs fall. Each stage is drawn at one size; none is
 * to scale.
 */

import { painted, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, ellipse, group, line, path, polygon, turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep, wrap } from "./kit.ts";
import { sharesAt } from "./life-stages.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type { StageDays } from "./flea-home.ts";

export const LARVAE = [
  "caterpillar",
  "crawler",
  "maggot",
  "grub",
  "burrower",
  "bristled",
] as const;
export const PUPAE = ["chrysalis", "pupa", "puparium", "cocoon"] as const;
export const EGG_SHAPES = ["cone", "spindle", "capsule", "round"] as const;
export const INSECT_STAGES = ["egg", "larva", "pupa", "adult"] as const;

/** What an insect's young are: what its build's "young" says. */
export interface Young {
  readonly larva: (typeof LARVAE)[number];
  readonly pupa: (typeof PUPAE)[number];
  readonly egg: (typeof EGG_SHAPES)[number];
  /** How many eggs are drawn, laid together. */
  readonly eggs: number;
  /** Pairs of fleshy filaments on a caterpillar, before and behind. */
  readonly filaments: number;
  readonly eggColor: string;
  readonly larvaColor: string;
  /** A larva's bands, or its spots. */
  readonly larvaAccent: string;
  /** A caterpillar's second band. */
  readonly larvaBand: string;
  readonly pupaColor: string;
  readonly pupaAccent: string;
  /** How long each stage lasts, in days, for a species that gives it. */
  readonly days?: StageDays;
}

/** Where the young are drawn: the ground they lie on, and their room. */
export interface Room {
  readonly ground: number;
  readonly middle: number;
  readonly width: number;
  readonly height: number;
}

const LEAF = "#6fa05a";
const TWIG = "#8a7152";
const INK = "#463c35";
const WAX = "#d9a441";

/**
 * How much of each stage shows at a stage from 0 to 3: all of one at each
 * whole number, and between two of them the one giving way to the next.
 */
export function stageShares(
  stage: number,
): Readonly<Record<(typeof INSECT_STAGES)[number], number>> {
  const [egg, larva, pupa, adult] = sharesAt(stage, INSECT_STAGES.length);
  return { egg: egg!, larva: larva!, pupa: pupa!, adult: adult! };
}

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

/** A ring of a soft body: its middle, half its depth, and which way is up. */
interface Ring {
  readonly p: Vec;
  readonly r: number;
  readonly n: Vec;
}

/** A soft body's rings from its tail (0) to its head (1). */
function ringsOf(
  spine: (s: number) => Vec,
  radius: (s: number) => number,
  n = 88,
  over = 0.01,
): Ring[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = i / n;
    const a = spine(Math.max(0, s - over));
    const b = spine(Math.min(1, s + over));
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return {
      p: spine(s),
      r: radius(s),
      n: [-(b[1] - a[1]) / d, (b[0] - a[0]) / d],
    };
  });
}

const ringAt = (rings: readonly Ring[], s: number): Ring =>
  rings[Math.round(clamp(s) * (rings.length - 1))]!;

const off = (ring: Ring, v: number): Vec => [
  ring.p[0] + ring.n[0] * ring.r * v,
  ring.p[1] + ring.n[1] * ring.r * v,
];

const skinOf = (rings: readonly Ring[]): P.Path =>
  P.smooth(
    [
      ...rings.map((r) => off(r, 1)),
      ...[...rings].reverse().map((r) => off(r, -1)),
    ],
    true,
  );

/** A line round a soft body at s, from its belly up, bowed as a ring is. */
function seam(rings: readonly Ring[], s: number): Vec[] {
  return Array.from({ length: 9 }, (_, i) => {
    const v = -1 + i / 4;
    return off(ringAt(rings, s + 0.012 * (1 - v * v)), v * 0.995);
  });
}

const band = (rings: readonly Ring[], s0: number, s1: number): Vec[] => [
  ...seam(rings, s0),
  ...seam(rings, s1).reverse(),
];

const closed = (pts: readonly Vec[]): P.Path => P.smooth(pts, true);

/** The egg or eggs, on a leaf where they stand on one. */
function drawEggs(y: Young, room: Room, outline?: string): Element[] {
  const filled = painted(outline);
  const round = y.egg === "round";
  const standing = y.egg !== "capsule" && !round;
  const inCell = y.larva === "grub" || y.larva === "burrower";
  const n = y.eggs;
  const tall = round ? 0.4 : n === 1 ? 1.05 : 0.6;
  const w = (round ? 0.5 : y.egg === "cone" ? 0.37 : 0.2) * tall;
  const shell =
    y.egg === "cone"
      ? closed([
          [-0.6 * w, 0],
          [-w, 0.3 * tall],
          [-0.86 * w, 0.62 * tall],
          [-0.4 * w, 0.92 * tall],
          [0, tall],
          [0.4 * w, 0.92 * tall],
          [0.86 * w, 0.62 * tall],
          [w, 0.3 * tall],
          [0.6 * w, 0],
        ])
      : round
        ? closed(
            Array.from({ length: 16 }, (_, i): Vec => {
              const a = (2 * Math.PI * i) / 16;
              return [w * libm.cos(a), w + w * libm.sin(a)];
            }),
          )
        : closed([
            [0, 0],
            [-0.8 * w, 0.2 * tall],
            [-w, 0.5 * tall],
            [-0.7 * w, 0.82 * tall],
            [0, tall],
            [0.7 * w, 0.82 * tall],
            [w, 0.5 * tall],
            [0.8 * w, 0.2 * tall],
          ]);
  // A flea's fall from the pet one by one, and lie apart in the carpet.
  const step =
    y.larva === "bristled"
      ? Math.min(0.8, 2 / n)
      : standing
        ? Math.min(0.26, 1.5 / n)
        : Math.min(0.42, 1.7 / Math.max(1, n));
  const eggs = Array.from({ length: n }, (_, i): [boolean, Element] => {
    // A clutch lies in two rows, the far one behind.
    const far = n > 3 && i % 2 === 1;
    const c = far ? toned(y.eggColor, -0.08) : y.eggColor;
    const x = (i - (n - 1) / 2) * step;
    const lean = n === 1 ? 0 : ((i * 37) % 11) - 5;
    const ridges =
      y.egg !== "cone"
        ? []
        : [-0.62, -0.22, 0.22, 0.62].map((v, k) =>
            path(
              P.smooth([
                [v * 0.62 * w, 0.04 * tall],
                [v * w, 0.34 * tall],
                [v * 0.8 * w, 0.66 * tall],
                [v * 0.25 * w, 0.95 * tall],
              ]),
              { key: `ridge${k}`, color: toned(c, -0.14), width: 0.014 },
            ),
          );
    return [
      far,
      group(
        standing
          ? { key: `egg${i}`, at: [x, 0.12 + (far ? 0.08 : 0)], rotate: lean }
          : {
              key: `egg${i}`,
              at: [x - tall / 2, w + (far ? 0.14 : 0)],
              rotate: -90 + lean,
            },
        [path(shell, { key: "shell", ...filled(c) }), ...ridges],
      ),
    ];
  });
  return [
    ...(standing && !inCell
      ? [leafOf(Math.min(2.1, room.width), outline)]
      : []),
    group({ key: "egg" }, [
      ...eggs.filter(([far]) => far).map(([, e]) => e),
      ...eggs.filter(([far]) => !far).map(([, e]) => e),
    ]),
  ];
}

/** The leaf the young stand on, its upper side up. */
function leafOf(w: number, outline?: string): Element {
  return group({ key: "leaf" }, [
    path(
      closed([
        [-w / 2, 0.02],
        [-0.3 * w, 0.14],
        [0.1 * w, 0.155],
        [w / 2, 0.05],
        [0.2 * w, -0.03],
        [-0.2 * w, -0.04],
      ]),
      { key: "blade", ...painted(outline)(LEAF) },
    ),
    path(
      P.smooth([
        [-w / 2 - 0.08, 0],
        [-0.2 * w, 0.06],
        [0.2 * w, 0.065],
        [w / 2 - 0.05, 0.05],
      ]),
      { key: "midrib", color: toned(LEAF, -0.16), width: 0.02 },
    ),
  ]);
}

/** The wax cell a bee's young are fed in, cut down the middle, its mouth up. */
function cellOf(w: number, h: number, inside: readonly Element[]): Element {
  const wall = 0.05;
  return group({ key: "cell" }, [
    polygon(
      [
        [-w / 2 - wall, h],
        [-w / 2, h],
        [-w / 2, 0.1 * h],
        [0, 0],
        [w / 2, 0.1 * h],
        [w / 2, h],
        [w / 2 + wall, h],
        [w / 2 + wall, 0.07 * h],
        [0, -wall],
        [-w / 2 - wall, 0.07 * h],
      ],
      { key: "wax", fill: WAX, stroke: null },
    ),
    group({ key: "young", at: [0, 0.05 * h] }, inside),
  ]);
}

/**
 * A wave of crawling along a soft body, from the tail to the head: how
 * far it has lifted the body at s, and how far that part has moved on
 * while the whole is drawn in place. It sets off behind the tail and runs
 * out past the head, so a whole count is at rest.
 */
function crawling(stride: number): {
  readonly lift: (s: number) => number;
  readonly ahead: (s: number) => number;
} {
  const t = wrap(stride);
  const w = lerp(-0.2, 1.2, t);
  return {
    lift: (s) => smoothstep(1 - Math.abs(s - w) / 0.2),
    ahead: (s) => smoothstep((w - s + 0.2) / 0.4) - t,
  };
}

const SEGMENTS = 13;

/** Where a caterpillar's prolegs and its true legs are, along its body. */
const PROLEGS = [0.05, 0.31, 0.39, 0.47, 0.55] as const;
const TRUE_LEGS = [0.8, 0.87, 0.94] as const;

/** A caterpillar: six true legs, and five pairs of prolegs behind them. */
function drawCaterpillar(
  y: Young,
  len: number,
  stride: number,
  outline?: string,
): Element[] {
  const filled = painted(outline);
  const R = 0.12 * len;
  const leg = 0.07 * len;
  const { lift, ahead } = crawling(stride);
  const rings = ringsOf(
    (s) => [
      len * (s - 0.5) * 0.9 + 0.06 * len * ahead(s),
      leg + R + 0.05 * len * lift(s),
    ],
    (s) =>
      R *
      Math.min(
        smoothstep((s + 0.06) / 0.17),
        lerp(1, 0.74, smoothstep((s - 0.74) / 0.26)),
      ) *
      (0.93 + 0.07 * Math.abs(libm.sin(Math.PI * s * SEGMENTS))),
    104,
    // Its rings stay nearly upright as the wave lifts them.
    0.16,
  );
  const at = (s: number): Ring => ringAt(rings, s);
  const w = 1 / SEGMENTS;
  const bands = Array.from({ length: SEGMENTS }, (_, i) => {
    const s = (i + 0.5) * w;
    return [
      polygon(band(rings, s - 0.32 * w, s + 0.04 * w), {
        key: `band${i}`,
        fill: y.larvaAccent,
        stroke: null,
      }),
      polygon(band(rings, s + 0.1 * w, s + 0.36 * w), {
        key: `stripe${i}`,
        fill: y.larvaBand,
        stroke: null,
      }),
    ];
  }).flat();
  const proleg = (s: number, far: boolean, i: number): Element => {
    const r = at(s);
    const up = 0.05 * len * lift(s);
    const x = r.p[0] + (far ? 0.022 * len : 0);
    const k = 0.026 * len;
    return group({ key: `proleg${i}${far ? "Far" : ""}` }, [
      polygon(
        [
          [x - k, r.p[1] - 0.6 * r.r],
          [x + k, r.p[1] - 0.6 * r.r],
          [x + 0.9 * k, up + 0.6 * k],
          [x + 1.3 * k, up],
          [x - 1.3 * k, up],
          [x - 0.9 * k, up + 0.6 * k],
        ],
        { key: "stub", ...filled(far ? toned(INK, 0.16) : INK) },
      ),
      ...(far
        ? []
        : [
            circle(0.4 * k, {
              key: "dot",
              at: [x, up + 1.7 * k],
              fill: "#f4f0e4",
              stroke: null,
            }),
          ]),
    ]);
  };
  const trueLeg = (s: number, far: boolean, i: number): Element => {
    const r = at(s);
    const x = r.p[0] + (far ? 0.02 * len : 0);
    return path(
      P.smooth([
        [x, r.p[1] - 0.7 * r.r],
        [x + 0.022 * len, r.p[1] - 1.2 * r.r],
        [x + 0.008 * len, 0.012 * len + 0.04 * len * lift(s)],
      ]),
      {
        key: `trueLeg${i}${far ? "Far" : ""}`,
        color: far ? toned(INK, 0.16) : INK,
        width: 0.024 * len,
        cap: "round",
      },
    );
  };
  const filament = (
    s: number,
    long: number,
    lean: number,
    key: string,
  ): Element => {
    const root = off(at(s), 0.85);
    return path(
      P.smooth([
        root,
        add(root, turn([0, long * 0.55], lean * 0.5)),
        add(root, turn([0, long], lean)),
      ]),
      { key, color: INK, width: 0.018 * len, cap: "round" },
    );
  };
  const hr = 0.8 * R;
  const tip = at(1).p;
  return [
    ...PROLEGS.map((s, i) => proleg(s, true, i)),
    ...TRUE_LEGS.map((s, i) => trueLeg(s, true, i)),
    ...(y.filaments === 0
      ? []
      : [
          group({ key: "filaments" }, [
            filament(0.86, 0.2 * len, -36, "front"),
            ...(y.filaments > 1
              ? [filament(0.16, 0.11 * len, 32, "rear")]
              : []),
          ]),
        ]),
    group(
      { key: "prolegs" },
      PROLEGS.map((s, i) => proleg(s, false, i)),
    ),
    group(
      { key: "trueLegs" },
      TRUE_LEGS.map((s, i) => trueLeg(s, false, i)),
    ),
    group({ key: "larvaBody" }, [
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      ...bands,
    ]),
    group({ key: "larvaHead", at: add(tip, [0.45 * hr, -0.08 * hr]) }, [
      circle(hr, { key: "skull", ...filled(INK) }),
      ...[
        [-0.2, 0.34],
        [0.3, 0.62],
      ].map(([a, b], i) =>
        path(
          P.smooth([
            [a! * hr, 0.82 * hr * (i === 0 ? 1 : 0.86)],
            [b! * hr, 0.15 * hr],
            [b! * 0.9 * hr, -0.55 * hr],
          ]),
          {
            key: `stripe${i}`,
            color: y.larvaBand,
            width: 0.15 * hr,
            cap: "round",
          },
        ),
      ),
      ellipse(0.22 * hr, 0.14 * hr, {
        key: "jaws",
        at: [0.5 * hr, -0.86 * hr],
        ...filled(toned(INK, 0.2)),
      }),
    ]),
  ];
}

/** A larva that walks on six legs: long, tapering, humped and spotted. */
function drawCrawler(
  y: Young,
  len: number,
  stride: number,
  outline?: string,
): Element[] {
  const filled = painted(outline);
  const R = 0.12 * len;
  const leg = 0.11 * len;
  const N = 11;
  const rings = ringsOf(
    (s) => [
      len * (s - 0.5) * 0.86,
      leg + R * lerp(0.5, 1, smoothstep(s / 0.6)),
    ],
    (s) =>
      R *
      lerp(0.22, 1, smoothstep(s / 0.55)) *
      lerp(1, 0.72, smoothstep((s - 0.8) / 0.2)) *
      (0.9 + 0.1 * Math.abs(libm.sin(Math.PI * s * N))),
  );
  const at = (s: number): Ring => ringAt(rings, s);
  const t = wrap(stride);
  // Out of rest and back to it over each whole count.
  const begun = smoothstep(Math.min(t, 1 - t) / 0.16);
  const limb = (i: number, far: boolean): Element => {
    const r = at([0.62, 0.75, 0.88][i]!);
    // Two feet of one side and one of the other step together.
    const a = 2 * Math.PI * (t + (i % 2 === 0 ? 0 : 0.5) + (far ? 0.5 : 0));
    const foot: Vec = [
      r.p[0] +
        [-0.1, 0.01, 0.11][i]! * len +
        begun * 0.05 * len * libm.cos(a) +
        (far ? 0.03 * len : 0),
      0.015 * len + begun * 0.04 * len * Math.max(0, libm.sin(a)),
    ];
    const root: Vec = [r.p[0] + (far ? 0.02 * len : 0), r.p[1] - 0.5 * r.r];
    return path(
      P.polyline([
        root,
        [
          lerp(root[0], foot[0], 0.6) + [-0.03, 0, 0.03][i]! * len,
          root[1] + 0.02 * len,
        ],
        foot,
      ]),
      {
        key: `leg${i}${far ? "Far" : ""}`,
        color: far ? toned(INK, 0.16) : INK,
        width: 0.03 * len,
        cap: "round",
        join: "round",
      },
    );
  };
  const hr = 0.52 * R;
  const tip = at(1).p;
  return [
    ...[0, 1, 2].map((i) => limb(i, true)),
    ...Array.from({ length: N - 1 }, (_, i) => {
      const root = off(at((i + 0.5) / N), 0.9);
      return line(root, add(root, [-0.01 * len, 0.03 * len]), {
        key: `bristle${i}`,
        color: toned(y.larvaColor, -0.12),
        width: 0.012 * len,
      });
    }),
    group({ key: "larvaBody" }, [
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      ...Array.from({ length: N - 1 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / N)), {
          key: `ring${i}`,
          color: toned(y.larvaColor, -0.12),
          width: 0.008 * len,
        }),
      ),
      ...[0.41, 0.68].map((s, i) =>
        ellipse(0.028 * len, 0.034 * len, {
          key: `spot${i}`,
          at: off(at(s), 0.3),
          fill: y.larvaAccent,
          stroke: null,
        }),
      ),
    ]),
    group(
      { key: "trueLegs" },
      [0, 1, 2].map((i) => limb(i, false)),
    ),
    group({ key: "larvaHead", at: add(tip, [0.5 * hr, -0.2 * hr]) }, [
      path(P.rect(-0.8 * hr, -0.8 * hr, 1.7 * hr, 1.6 * hr, 0.4 * hr), {
        key: "skull",
        ...filled(INK),
      }),
      circle(0.16 * hr, {
        key: "eyespot",
        at: [0.35 * hr, 0.3 * hr],
        fill: "#e8e2d4",
        stroke: null,
      }),
    ]),
  ];
}

/** A legless larva, narrow at the head, its blunt tail bearing spiracles. */
function drawMaggot(
  y: Young,
  len: number,
  stride: number,
  outline?: string,
): Element[] {
  const filled = painted(outline);
  const { lift, ahead } = crawling(stride);
  const radius = (s: number): number =>
    0.14 *
    len *
    smoothstep((s + 0.06) / 0.12) *
    lerp(1, 0.2, smoothstep((s - 0.3) / 0.75)) *
    (0.95 + 0.05 * Math.abs(libm.sin(Math.PI * s * 11))) *
    (1 + 0.12 * lift(s));
  const rings = ringsOf(
    (s) => [len * (s - 0.5) * 0.92 + 0.07 * len * ahead(s), radius(s)],
    radius,
    88,
    0.16,
  );
  const at = (s: number): Ring => ringAt(rings, s);
  const tip = at(1).p;
  return [
    group({ key: "larvaBody" }, [
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      ...Array.from({ length: 10 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / 11)), {
          key: `ring${i}`,
          color: toned(y.larvaColor, -0.12),
          width: 0.009 * len,
        }),
      ),
    ]),
    group(
      { key: "spiracles" },
      [0.4, -0.05].map((v, i) =>
        circle(0.018 * len, {
          key: `spiracle${i}`,
          at: off(at(0.02), v),
          ...filled("#8a5a33"),
        }),
      ),
    ),
    group({ key: "larvaHead" }, [
      path(
        P.smooth([
          add(tip, [-0.07 * len, 0.004 * len]),
          add(tip, [-0.005 * len, 0.006 * len]),
          add(tip, [0.022 * len, -0.016 * len]),
        ]),
        { key: "hooks", color: INK, width: 0.018 * len, cap: "round" },
      ),
    ]),
  ];
}

/** A grub curled where it is fed, legless and blind. */
function drawGrub(y: Young, size: number, outline?: string): Element[] {
  const filled = painted(outline);
  const R = 0.3 * size;
  const rings = ringsOf(
    (s) => {
      const a = ((205 - 250 * s) * Math.PI) / 180;
      return [R * libm.cos(a), 0.52 * size + R * libm.sin(a)];
    },
    (s) =>
      0.2 *
      size *
      Math.min(
        smoothstep((s + 0.1) / 0.28),
        lerp(1, 0.62, smoothstep((s - 0.6) / 0.4)),
      ) *
      (0.95 + 0.05 * Math.abs(libm.sin(Math.PI * s * 12))),
  );
  return [
    group({ key: "larvaBody" }, [
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      ...Array.from({ length: 11 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / 12)), {
          key: `ring${i}`,
          color: toned(y.larvaColor, -0.12),
          width: 0.012 * size,
        }),
      ),
    ]),
    circle(0.115 * size, {
      key: "larvaHead",
      at: ringAt(rings, 1).p,
      ...filled(toned(y.larvaColor, -0.1)),
    }),
  ];
}

const WOOD = "#b28a5c";
const ROTTED = "#d9bd92";

const SOIL = "#8a6a4a";
const PACKED = "#c9ab82";

/**
 * The chamber a beetle's young lie in: in the rotting wood they eat, then,
 * as a pupa, in a cocoon of packed soil.
 */
function chamberOf(
  size: number,
  inside: readonly Element[],
  soil: boolean,
): Element {
  const w = 1.24 * size;
  const h = 1.12 * size;
  const round = (k: number): Vec[] =>
    Array.from({ length: 28 }, (_, i) => {
      const a = (2 * Math.PI * i) / 28;
      // Not quite round, as what is gnawed is not.
      const r = k * (1 + 0.025 * libm.sin(3 * a + 1) + 0.02 * libm.sin(5 * a));
      return [(w / 2) * r * libm.cos(a), h / 2 + (h / 2) * r * libm.sin(a)];
    });
  // Its grain runs along it, and bends round the chamber.
  // Round the chamber, between it and the log's own edge.
  const crumbs = (
    [
      [12, 0.036],
      [58, 0.028],
      [101, 0.034],
      [150, 0.026],
      [203, 0.037],
      [251, 0.03],
      [309, 0.034],
    ] as const
  ).map(([degrees, r], i) =>
    circle(r * size, {
      key: `crumb${i}`,
      at: [
        (w / 2) * 1.05 * libm.cos((degrees * Math.PI) / 180),
        h / 2 + (h / 2) * 1.05 * libm.sin((degrees * Math.PI) / 180),
      ],
      fill: toned(SOIL, i % 2 === 0 ? -0.1 : 0.1),
      stroke: null,
    }),
  );
  const grain = [-1, 1].flatMap((sd) =>
    [0.82, 0.94].map((k, i) =>
      path(
        P.smooth(
          Array.from({ length: 9 }, (_, j): Vec => {
            const a = sd * lerp(0.25, Math.PI - 0.25, j / 8);
            return [
              (w / 2) * 1.16 * k * libm.cos(a),
              h / 2 + (h / 2) * 1.18 * k * libm.sin(a),
            ];
          }),
        ),
        {
          key: `grain${sd > 0 ? "Up" : "Down"}${i}`,
          color: toned(WOOD, -0.12),
          width: 0.014 * size,
          cap: "round",
        },
      ),
    ),
  );
  return group({ key: soil ? "soil" : "wood" }, [
    path(closed(round(1.2)), {
      key: "log",
      fill: soil ? SOIL : WOOD,
      stroke: null,
    }),
    ...(soil ? crumbs : grain),
    path(closed(round(0.9)), {
      key: "hollow",
      fill: soil ? PACKED : ROTTED,
      stroke: null,
    }),
    group({ key: "young", at: [0, 0.1 * h] }, inside),
  ]);
}

/**
 * A beetle's grub that eats its way through rotting wood: soft and curled
 * in a C, its head hard, with jaws, and six short legs behind it.
 */
function drawBurrower(y: Young, size: number, outline?: string): Element[] {
  const filled = painted(outline);
  const R = 0.32 * size;
  const rings = ringsOf(
    (s) => {
      const a = ((-48 + 236 * s) * Math.PI) / 180;
      return [-R * libm.cos(a) * 1.02, 0.45 * size - R * libm.sin(a)];
    },
    (s) =>
      0.145 *
      size *
      Math.min(
        // Its tail end is the stoutest.
        Math.sqrt(clamp((s + 0.02) / 0.16)),
        lerp(1.06, 0.72, smoothstep((s - 0.35) / 0.65)),
      ) *
      (0.955 + 0.045 * Math.abs(libm.sin(Math.PI * s * 12))),
  );
  const head = ringAt(rings, 1);
  const before = ringAt(rings, 0.93);
  const d = [head.p[0] - before.p[0], head.p[1] - before.p[1]];
  const m = Math.hypot(d[0]!, d[1]!) || 1;
  const f: Vec = [d[0]! / m, d[1]! / m];
  // Toward the middle of the curl, where its legs and jaws are.
  const mid: Vec = [0, 0.45 * size];
  const toMid = (p: Vec): Vec => {
    const v: Vec = [mid[0] - p[0], mid[1] - p[1]];
    const n = Math.hypot(v[0], v[1]) || 1;
    return [v[0] / n, v[1] / n];
  };
  const legs = [0.68, 0.78, 0.88].map((s, i) => {
    const r = ringAt(rings, s);
    const v = toMid(r.p);
    const at = (k: number, along: number): Vec => [
      r.p[0] + v[0] * k * size + f[0] * along * size,
      r.p[1] + v[1] * k * size + f[1] * along * size,
    ];
    return path(P.smooth([at(0.08, 0), at(0.145, 0), at(0.175, 0.03)]), {
      key: `leg${i}`,
      color: y.larvaAccent,
      width: 0.03 * size,
      cap: "round",
    });
  });
  const v = toMid(head.p);
  const face = (k: number, along: number): Vec => [
    head.p[0] + v[0] * k * size + f[0] * along * size,
    head.p[1] + v[1] * k * size + f[1] * along * size,
  ];
  return [
    group({ key: "larvaBody" }, [
      group({ key: "trueLegs" }, legs),
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      ...Array.from({ length: 11 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / 12)), {
          key: `ring${i}`,
          color: toned(y.larvaColor, -0.12),
          width: 0.011 * size,
        }),
      ),
    ]),
    group({ key: "larvaHead" }, [
      path(P.smooth([face(0.07, 0.09), face(0.14, 0.11), face(0.17, 0.06)]), {
        key: "jaws",
        color: toned(y.larvaAccent, -0.3),
        width: 0.036 * size,
        cap: "round",
      }),
      circle(0.118 * size, {
        key: "skull",
        at: face(0.01, 0.04),
        ...filled(y.larvaAccent),
      }),
    ]),
  ];
}

/** A chrysalis hung by its tail from a twig, its head below. */
function drawChrysalis(y: Young, tall: number, outline?: string): Element[] {
  const c = y.pupaColor;
  const gold = y.pupaAccent;
  const w = 0.23 * tall;
  const top = 0.88 * tall;
  const right: Vec[] = [
    [0.24 * w, 0.98 * top],
    [0.82 * w, 0.89 * top],
    [1.04 * w, 0.75 * top],
    [w, 0.58 * top],
    [0.92 * w, 0.4 * top],
    [0.8 * w, 0.24 * top],
    [0.46 * w, 0.1 * top],
  ];
  const left = [...right].reverse().map(([x, h]): Vec => [-0.9 * x, h]);
  // How far out the case is at a share of its height.
  const wide = (h: number): number => {
    const i = Math.max(
      1,
      right.findIndex(([, y]) => y <= h * top),
    );
    const [a, b] = [right[i - 1]!, right[i]!];
    return lerp(b[0], a[0], (h * top - b[1]) / (a[1] - b[1]));
  };
  const rim = (h: number, key: string, color: string, width: number) =>
    path(
      P.smooth([
        [-0.88 * wide(h), h * top],
        [0, (h - 0.03) * top],
        [0.98 * wide(h), h * top],
      ]),
      { key, color, width: width * tall },
    );
  return [
    path(
      P.smooth([
        [-0.5 * tall, 0.965 * tall],
        [0, 0.98 * tall],
        [0.5 * tall, 0.955 * tall],
      ]),
      { key: "twig", color: TWIG, width: 0.045 * tall, cap: "round" },
    ),
    path(
      P.polyline([
        [0, 0.97 * tall],
        [0, 0.95 * top],
      ]),
      { key: "cremaster", color: INK, width: 0.03 * tall, cap: "round" },
    ),
    group({ key: "pupa" }, [
      path(closed([...right, [0, 0.07 * top], ...left]), {
        key: "case",
        ...painted(outline)(c),
      }),
      // The wings, and the rings of the body, under the case.
      path(
        P.smooth([
          [0.9 * w, 0.6 * top],
          [0.3 * w, 0.52 * top],
          [-0.1 * w, 0.3 * top],
          [0.1 * w, 0.12 * top],
        ]),
        { key: "wingCase", color: toned(c, -0.1), width: 0.012 * tall },
      ),
      rim(0.84, "ring0", toned(c, -0.1), 0.01),
      rim(0.9, "ring1", toned(c, -0.1), 0.01),
      // A gold and black rim round the widest place.
      rim(0.755, "rimDark", INK, 0.022),
      rim(0.772, "rim", gold, 0.016),
      ...(
        [
          [0.28, 0.2],
          [-0.3, 0.22],
          [0.56, 0.28],
          [0.1, 0.13],
        ] as const
      ).map(([x, h], i) =>
        circle(0.013 * tall, {
          key: `gold${i}`,
          at: [x * w, h * top],
          fill: gold,
          stroke: null,
        }),
      ),
    ]),
  ];
}

/** A pupa held to a leaf by its tail, hunched, its wings outside. */
function drawBarePupa(y: Young, size: number, outline?: string): Element[] {
  const filled = painted(outline);
  const c = y.pupaColor;
  const base = 0.1;
  const at = (x: number, h: number): Vec => [x * size, base + h * size];
  return [
    leafOf(1.6 * size, outline),
    group({ key: "pupa" }, [
      path(
        closed([
          at(-0.5, 0.02),
          at(-0.44, 0.18),
          at(-0.22, 0.38),
          at(0.06, 0.45),
          at(0.33, 0.37),
          at(0.5, 0.17),
          at(0.45, 0.02),
          at(0, -0.02),
        ]),
        { key: "case", ...filled(c) },
      ),
      ...[-0.33, -0.2, -0.07].map((x, i) =>
        path(
          P.smooth([
            at(x - 0.03, 0.02),
            at(x + 0.025, 0.16 + 0.03 * i),
            at(x, 0.29 + 0.07 * i),
          ]),
          { key: `seam${i}`, color: toned(c, -0.14), width: 0.014 * size },
        ),
      ),
      ...[-0.25, -0.11, 0.13].map((x, i) =>
        ellipse(0.032 * size, 0.055 * size, {
          key: `spot${i}`,
          at: at(x, [0.2, 0.26, 0.36][i]!),
          fill: y.pupaAccent,
          stroke: null,
        }),
      ),
      // The wing case down its side, and the head bent under.
      path(
        closed([at(0.02, 0.28), at(0.22, 0.25), at(0.2, 0.06), at(0.02, 0.03)]),
        { key: "wingCase", ...filled(toned(c, -0.1)) },
      ),
      ellipse(0.09 * size, 0.08 * size, {
        key: "face",
        at: at(0.37, 0.11),
        ...filled(toned(c, -0.18)),
      }),
    ]),
  ];
}

/** A pupa standing in its cell, its legs and antennae folded outside it. */
function drawFoldedPupa(y: Young, size: number, outline?: string): Element[] {
  const filled = painted(outline);
  const c = y.pupaColor;
  const at = (x: number, h: number): Vec => [x * size, h * size];
  const fold = (pts: readonly Vec[], key: string, w = 0.035): Element =>
    path(P.smooth(pts), {
      key,
      color: toned(c, -0.2),
      width: w * size,
      cap: "round",
    });
  return [
    group({ key: "pupa" }, [
      path(
        closed([
          at(0, 0.02),
          at(-0.2, 0.12),
          at(-0.25, 0.3),
          at(-0.14, 0.46),
          at(0.14, 0.46),
          at(0.25, 0.3),
          at(0.2, 0.12),
        ]),
        { key: "abdomen", ...filled(c) },
      ),
      ...[0.14, 0.24, 0.34].map((h, i) =>
        fold([at(-0.22, h), at(0, h - 0.03), at(0.22, h)], `ring${i}`, 0.012),
      ),
      ellipse(0.2 * size, 0.17 * size, {
        key: "thorax",
        at: at(0, 0.58),
        ...filled(toned(c, -0.04)),
      }),
      ellipse(0.17 * size, 0.13 * size, {
        key: "face",
        at: at(0, 0.83),
        ...filled(c),
      }),
      ellipse(0.04 * size, 0.075 * size, {
        key: "eyeLeft",
        at: at(-0.12, 0.84),
        ...filled(y.pupaAccent),
      }),
      ellipse(0.04 * size, 0.075 * size, {
        key: "eyeRight",
        at: at(0.12, 0.84),
        ...filled(y.pupaAccent),
      }),
      ...[-1, 1].flatMap((d) => [
        fold(
          [at(0.17 * d, 0.6), at(0.12 * d, 0.48), at(0.03 * d, 0.42)],
          `leg${d < 0 ? "Left" : "Right"}`,
        ),
        fold(
          [at(0.2 * d, 0.5), at(0.15 * d, 0.36), at(0.05 * d, 0.26)],
          `leg${d < 0 ? "Left" : "Right"}2`,
        ),
        fold(
          [at(0.04 * d, 0.8), at(0.07 * d, 0.68), at(0.05 * d, 0.6)],
          `antenna${d < 0 ? "Left" : "Right"}`,
          0.025,
        ),
      ]),
    ]),
  ];
}

/** A puparium: the larva's last skin, hard and ringed, round at each end. */
function drawPuparium(y: Young, len: number, outline?: string): Element[] {
  const c = y.pupaColor;
  const R = 0.17 * len;
  const rings = ringsOf(
    (s) => [len * (s - 0.5) * 0.92, R],
    (s) =>
      R *
      Math.min(
        Math.sqrt(clamp((s + 0.015) / 0.2)),
        Math.sqrt(clamp((1.01 - s) / 0.26)),
      ) *
      (0.97 + 0.03 * Math.abs(libm.sin(Math.PI * s * 9))),
  );
  return [
    group({ key: "pupa" }, [
      path(skinOf(rings), { key: "case", ...painted(outline)(c) }),
      ...Array.from({ length: 8 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / 9)), {
          key: `ring${i}`,
          color: toned(c, -0.14),
          width: 0.012 * len,
        }),
      ),
    ]),
  ];
}

export const CARPET = "#7d8aa0";
/** What a flea's larva eats: the adults' droppings, dried blood. */
export const FLEA_DIRT = "#3a1a1e";
const GUT = "#5b2130";

/**
 * A flea's larva: slender, legless and blind, a brown head capsule with
 * jaws, a ring of bristles round each of its thirteen segments, two
 * anal struts at its tail, and its gut, through its pale skin, dark with
 * the flea dirt it eats.
 */
export function drawBristled(
  y: Young,
  len: number,
  stride: number,
  outline?: string,
): Element[] {
  const filled = painted(outline);
  const { lift, ahead } = crawling(stride);
  const r0 = 0.062 * len;
  const radius = (s: number): number =>
    r0 *
    Math.sqrt(clamp((s + 0.03) / 0.1)) *
    lerp(1, 0.8, smoothstep((s - 0.55) / 0.45)) *
    (0.93 + 0.07 * Math.abs(libm.sin(Math.PI * s * SEGMENTS))) *
    (1 + 0.1 * lift(s));
  const rings = ringsOf(
    (s) => [len * (s - 0.52) * 0.86 + 0.06 * len * ahead(s), radius(s)],
    radius,
    104,
    0.12,
  );
  const at = (s: number): Ring => ringAt(rings, s);
  const along = (r: Ring): Vec => [r.n[1], -r.n[0]];
  const bristle = (s: number, v: number, k: number, key: string) => {
    const r = at(s);
    const t = along(r);
    const from = off(r, 0.92 * v);
    const reach = 1.25 * r0 * k;
    return path(
      P.smooth([
        from,
        [
          from[0] + (r.n[0] * v * 0.7 - t[0] * 0.5) * reach,
          from[1] + (r.n[1] * v * 0.7 - t[1] * 0.5) * reach,
        ],
        [
          from[0] + (r.n[0] * v * 0.85 - t[0] * 1.1) * reach,
          from[1] + (r.n[1] * v * 0.85 - t[1] * 1.1) * reach,
        ],
      ]),
      {
        key,
        color: toned(y.larvaAccent, -0.15),
        width: 0.006 * len,
        cap: "round",
      },
    );
  };
  const tail = at(0);
  const tt = along(tail);
  const head = at(1);
  const ht = along(head);
  const face: Vec = [
    head.p[0] + ht[0] * 0.045 * len,
    head.p[1] + ht[1] * 0.045 * len,
  ];
  return [
    group(
      { key: "analStruts" },
      [0, 1].map((i) =>
        path(
          P.smooth([
            off(tail, -0.1 - 0.25 * i),
            [
              tail.p[0] - tt[0] * 0.07 * len,
              tail.p[1] - tt[1] * 0.07 * len - 0.02 * len * (1 + i * 0.4),
            ],
            [tail.p[0] - tt[0] * 0.095 * len, tail.p[1] - 0.005 * len * i],
          ]),
          {
            key: `strut${i}`,
            color: toned(y.larvaAccent, i === 0 ? -0.2 : 0.05),
            width: 0.013 * len,
            cap: "round",
          },
        ),
      ),
    ),
    group({ key: "larvaBody" }, [
      path(skinOf(rings), { key: "skin", ...filled(y.larvaColor) }),
      path(
        closed([
          ...Array.from({ length: 20 }, (_, i) =>
            off(at(0.1 + 0.7 * (i / 19)), 0.38),
          ),
          ...Array.from({ length: 20 }, (_, i) =>
            off(at(0.8 - 0.7 * (i / 19)), -0.3),
          ),
        ]),
        { key: "larvaGut", fill: GUT, stroke: null, opacity: 0.8 },
      ),
      ...Array.from({ length: SEGMENTS - 1 }, (_, i) =>
        path(P.smooth(seam(rings, (i + 1) / SEGMENTS)), {
          key: `seg${i}`,
          color: toned(y.larvaColor, -0.14),
          width: 0.006 * len,
        }),
      ),
    ]),
    group(
      { key: "bristles" },
      Array.from({ length: SEGMENTS }, (_, i) => {
        const s = (i + 0.55) / SEGMENTS;
        return [
          bristle(s, 1, 1, `b${i}`),
          bristle(s - 0.012, 1, 0.75, `c${i}`),
          bristle(s, -1, 0.45, `d${i}`),
        ];
      }).flat(),
    ),
    group({ key: "larvaHead" }, [
      ellipse(0.06 * len, 0.052 * len, {
        key: "capsule",
        at: face,
        rotate: (libm.atan2(ht[1], ht[0]) * 180) / Math.PI,
        ...filled(y.larvaAccent),
      }),
      path(
        P.smooth([
          [face[0] + 0.04 * len, face[1] - 0.022 * len],
          [face[0] + 0.07 * len, face[1] - 0.03 * len],
          [face[0] + 0.078 * len, face[1] - 0.046 * len],
        ]),
        {
          key: "jaws",
          color: toned(y.larvaAccent, -0.35),
          width: 0.014 * len,
          cap: "round",
        },
      ),
      path(
        P.smooth([
          [face[0] + 0.01 * len, face[1] + 0.045 * len],
          [face[0] + 0.03 * len, face[1] + 0.08 * len],
          [face[0] + 0.06 * len, face[1] + 0.095 * len],
        ]),
        {
          key: "seta",
          color: toned(y.larvaAccent, -0.15),
          width: 0.006 * len,
          cap: "round",
        },
      ),
    ]),
  ];
}

/**
 * A flea's pupa in its cocoon of silk, debris stuck all over it: the
 * silk is solid, and the pupa shows through it faintly, darker than the
 * silk in both themes; the strands of silk lie inside its outline.
 */
export function drawCocoon(y: Young, len: number, outline?: string): Element[] {
  const filled = painted(outline);
  const rx = 0.3 * len;
  const ry = 0.16 * len;
  const mid: Vec = [0, ry * 1.02];
  const oval = (k: number, wob: number): Vec[] =>
    Array.from({ length: 24 }, (_, i) => {
      const a = (2 * Math.PI * i) / 24;
      const r = 1 + wob * libm.sin(3 * a + 0.7) + 0.6 * wob * libm.sin(7 * a);
      return [
        mid[0] + rx * k * r * libm.cos(a),
        mid[1] + ry * k * r * libm.sin(a),
      ];
    });
  const silk = oval(1, 0.03);
  // The pupa inside, its legs and head folded under it, head to the
  // right, seen faintly through the silk.
  const pupa = group({ key: "pupa", opacity: 0.4 }, [
    path(
      closed([
        [-0.2 * len, mid[1] - 0.01 * len],
        [-0.16 * len, mid[1] + 0.07 * len],
        [0.02 * len, mid[1] + 0.09 * len],
        [0.17 * len, mid[1] + 0.06 * len],
        [0.21 * len, mid[1] - 0.01 * len],
        [0.15 * len, mid[1] - 0.07 * len],
        [-0.1 * len, mid[1] - 0.07 * len],
      ]),
      { key: "body", fill: toned(y.pupaColor, -0.45), stroke: null },
    ),
    ...[0.02, 0.08, 0.13].map((x, i) =>
      path(
        P.smooth([
          [x * len, mid[1] - 0.06 * len],
          [(x - 0.04) * len, mid[1] - 0.02 * len],
          [(x - 0.07) * len, mid[1] + 0.03 * len],
        ]),
        {
          key: `fold${i}`,
          color: toned(y.pupaColor, -0.7),
          width: 0.01 * len,
        },
      ),
    ),
  ]);
  const bits = (
    [
      [20, 0.9, 0.03, 0],
      [62, 0.85, 0.022, 1],
      [110, 0.95, 0.028, 2],
      [150, 0.9, 0.02, 0],
      [200, 0.92, 0.03, 1],
      [240, 0.8, 0.024, 2],
      [290, 0.93, 0.026, 0],
      [330, 0.86, 0.021, 1],
      [90, 0.55, 0.018, 2],
      [180, 0.45, 0.02, 0],
    ] as const
  ).map(([deg, k, r, kind], i) => {
    const a = (deg * Math.PI) / 180;
    const p: Vec = [
      mid[0] + rx * k * libm.cos(a),
      mid[1] + ry * k * libm.sin(a),
    ];
    return kind === 2
      ? path(
          P.smooth([
            [p[0] - 0.05 * len, p[1] - 0.01 * len],
            [p[0], p[1] + 0.012 * len],
            [p[0] + 0.05 * len, p[1] - 0.004 * len],
          ]),
          {
            key: `bit${i}`,
            color: toned(CARPET, 0.1),
            width: 0.012 * len,
            cap: "round",
          },
        )
      : ellipse(r * len, 0.7 * r * len, {
          key: `bit${i}`,
          at: p,
          rotate: deg,
          fill: kind === 0 ? "#8b7a66" : "#a99a86",
          stroke: null,
        });
  });
  return [
    group({ key: "cocoon" }, [
      path(closed(silk), {
        key: "silk",
        ...filled(y.pupaColor),
      }),
      pupa,
      group(
        // Each strand ends inside the oval, and the oval clips it too.
        { key: "threads", clip: silk },
        [-0.45, -0.05, 0.35].map((v, i) =>
          path(
            P.smooth([
              [mid[0] - rx * 0.8 * Math.sqrt(1 - v * v), mid[1] + ry * v],
              [mid[0], mid[1] + ry * (v + 0.2)],
              [mid[0] + rx * 0.8 * Math.sqrt(1 - v * v), mid[1] + ry * v],
            ]),
            {
              key: `t${i}`,
              color: toned(y.pupaColor, 0.12),
              width: 0.006 * len,
            },
          ),
        ),
      ),
      group({ key: "debris" }, bits),
    ]),
  ];
}

/**
 * The carpet a flea's young live in: its backing, the pile standing up
 * from it, and the flea dirt that falls from the pet among the fibers;
 * the young lie low in it, a few fibers in front of them.
 */
function carpetOf(w: number, inside: readonly Element[]): Element[] {
  const fiber = (x: number, h: number, sway: number, key: string, c: string) =>
    path(
      P.smooth([
        [x, 0],
        [x + 0.4 * sway, 0.5 * h],
        [x + sway, h],
      ]),
      { key, color: c, width: 0.014 * w, cap: "round" },
    );
  const n = 26;
  const behind = Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1) - 0.5) * w;
    const h = (0.26 + 0.05 * libm.sin(i * 2.3)) * w;
    return fiber(
      x,
      h,
      0.03 * w * libm.sin(i * 1.7),
      `f${i}`,
      toned(CARPET, -0.12 + 0.06 * libm.sin(i * 3.1)),
    );
  });
  const front = Array.from({ length: 4 }, (_, i) => {
    const x = ((i + 0.3) / 4 - 0.5) * w;
    const h = (0.12 + 0.03 * libm.sin(i * 1.9)) * w;
    return fiber(
      x,
      h,
      0.02 * w * libm.sin(i * 2.6),
      `g${i}`,
      toned(CARPET, 0.1),
    );
  });
  const dirt = Array.from({ length: 7 }, (_, i) =>
    ellipse(0.012 * w, 0.007 * w, {
      key: `d${i}`,
      at: [
        ((i + 0.5) / 7 - 0.5) * 0.9 * w + 0.03 * w * libm.sin(i * 5.1),
        0.012 * w,
      ],
      rotate: 30 * libm.sin(i * 2.2),
      fill: FLEA_DIRT,
      stroke: null,
    }),
  );
  return [
    group({ key: "carpet" }, [
      polygon(
        [
          [-0.55 * w, -0.06 * w],
          [0.55 * w, -0.06 * w],
          [0.55 * w, 0],
          [-0.55 * w, 0],
        ],
        { key: "backing", fill: toned(CARPET, -0.3), stroke: null },
      ),
      group({ key: "pile" }, behind),
    ]),
    group({ key: "fleaDirt" }, dirt),
    group({ key: "young", at: [0, 0.005 * w] }, inside),
    group({ key: "pileFront" }, front),
  ];
}

/** A pupa of the kind the build gives. */
function pupaOf(y: Young, room: Room, outline?: string): Element[] {
  switch (y.pupa) {
    case "chrysalis":
      return drawChrysalis(y, Math.min(1.9, room.height), outline);
    case "pupa":
      return drawBarePupa(
        y,
        Math.min(1.2, 0.58 * room.width, room.height / 0.62),
        outline,
      );
    case "puparium":
      return drawPuparium(y, Math.min(1.5, 0.75 * room.width), outline);
    case "cocoon":
      return drawCocoon(y, larvaLength(room), outline);
  }
}

/** How long a larva is drawn, in its room. */
const larvaLength = (room: Room): number => Math.min(2, 0.92 * room.width);

const grubSize = (room: Room): number => Math.min(1.35, room.height);

/** One of the young at a stage, standing on its ground at [0, 0]. */
export function drawYoung(
  y: Young,
  room: Room,
  at: "egg" | "larva" | "pupa",
  stride: number,
  outline?: string,
): Element[] {
  const len = larvaLength(room);
  if (y.larva === "grub") {
    // Each stage in the cell it was laid in.
    const size = grubSize(room);
    return [
      cellOf(0.98 * size, 1.06 * size, [
        ...(at === "egg"
          ? drawEggs(y, room, outline)
          : at === "larva"
            ? drawGrub(y, 0.95 * size, outline)
            : drawFoldedPupa(y, 0.95 * size, outline)),
      ]),
    ];
  }
  if (y.larva === "burrower") {
    const size = grubSize(room);
    return [
      chamberOf(
        size,
        at === "egg"
          ? drawEggs(y, room, outline)
          : at === "larva"
            ? drawBurrower(y, size, outline)
            : drawFoldedPupa(y, 0.92 * size, outline),
        at === "pupa",
      ),
    ];
  }
  if (y.larva === "bristled") {
    return carpetOf(
      1.1 * len,
      at === "egg"
        ? drawEggs(y, room, outline)
        : at === "larva"
          ? drawBristled(y, len, stride, outline)
          : pupaOf(y, room, outline),
    );
  }
  if (at === "egg") {
    return drawEggs(y, room, outline);
  }
  if (at === "larva") {
    switch (y.larva) {
      case "caterpillar":
        return drawCaterpillar(y, len, stride, outline);
      case "crawler":
        return drawCrawler(y, len, stride, outline);
      default:
        return drawMaggot(y, len, stride, outline);
    }
  }
  return pupaOf(y, room, outline);
}

/** Where a larva's parts are, for a label, facing right. */
export function larvaAnchors(y: Young, room: Room): Record<string, Vec> {
  const len = larvaLength(room);
  const size = grubSize(room);
  switch (y.larva) {
    case "grub":
      return {
        head: [0.21 * size, 0.31 * size],
        abdomen: [-0.27 * size, 0.4 * size],
      };
    case "burrower":
      return {
        head: [0.24 * size, 0.41 * size],
        abdomen: [-0.2 * size, 0.3 * size],
      };
    case "bristled":
      return {
        head: [0.43 * len, 0.06 * len],
        mouth: [0.5 * len, 0.03 * len],
        abdomen: [-0.25 * len, 0.06 * len],
      };
    case "maggot":
      return {
        head: [0.46 * len, 0.028 * len],
        mouth: [0.48 * len, 0.015 * len],
        abdomen: [-0.42 * len, 0.14 * len],
      };
    default:
      return {
        head: [0.49 * len, 0.24 * len],
        mouth: [0.5 * len, 0.12 * len],
        abdomen: [-0.4 * len, 0.2 * len],
        foot: [0.36 * len, 0.015 * len],
      };
  }
}
