/**
 * Animals of ancient seas, small enough to stand in a scene of many:
 * those of the Cambrian explosion (cambrian.ts), those a mass
 * extinction took (mass-extinctions.ts), and the first large ones to
 * breathe the sea's oxygen (oxygenation.ts). Each is about 1 long, faces
 * right, and is drawn about its middle, or from its foot where it stands
 * on the seabed. Their shapes are their fossils'; their colors are
 * inferred, since hardly any fossil this old keeps its own.
 */

import {
  TAU,
  add,
  darker,
  dots,
  facets,
  lighter,
  mid,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, oval, through } from "./plant-geom.ts";

const range = <T>(n: number, f: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => f(i));
const EYE = "#40302a";
const GLINT = "#f4efe4";
/** An eye with a glint, so it reads as one. */
const eye = (at: Vec, r: number): Element[] => [
  dots([[at[0], at[1], r]], EYE),
  dots([[at[0] + 0.3 * r, at[1] + 0.35 * r, 0.32 * r]], GLINT),
];
/** A leaf-shaped blade from `a` to `b`, `half` its half width. */
const blade = (a: Vec, b: Vec, half: number, belly = 0.45): Vec[] =>
  ribbon(
    range(9, (i) => mid(a, b, i / 8)),
    (u) =>
      half *
      (u < belly
        ? libm.sin((0.35 + 0.65 * (u / belly)) * (Math.PI / 2))
        : libm.cos(((u - belly) / (1 - belly)) * (Math.PI / 2)) * 0.97 + 0.03),
  );
/** A line's point at a share of its points. */
const at = (line: readonly Vec[], u: number): Vec => {
  const x = u * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(x));
  return mid(line[i]!, line[i + 1]!, x - i);
};
/** A tube along a line, cut square at both ends, for one with a mouth. */
const sleeve = (line: readonly Vec[], half: (u: number) => number): Vec[] => {
  const n = line.length - 1;
  return [
    ...line.map((_, i) => beside(line, i / n, half(i / n))),
    ...line.map((_, i) => beside(line, 1 - i / n, -half(1 - i / n))),
  ];
};
/** The unit normal of a line, to its left, at a share of its points. */
const across = (line: readonly Vec[], u: number): Vec => {
  const a = at(line, Math.max(0, u - 0.02));
  const b = at(line, Math.min(1, u + 0.02));
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
};
const beside = (line: readonly Vec[], u: number, by: number): Vec => {
  const n = across(line, u);
  return add(at(line, u), [n[0] * by, n[1] * by]);
};

// ----- Before the Cambrian ---------------------------------------------------------------

/** Charnia, standing on its holdfast, 1 tall: branches left and right by turns. */
export function charnia(color = "#c98f9b", lean = 0.12): Element[] {
  const stem = through(
    [
      [0, 0],
      [0.02, 0.2],
      [0.5 * lean, 0.55],
      [lean, 1],
    ],
    10,
  );
  const n = 13;
  const branches = range(2 * n, (k) => {
    const side = k % 2 === 0 ? 1 : -1;
    const u = lerp(0.2, 0.95, k / (2 * n - 1));
    const long = 0.27 * libm.sin(lerp(0.42, 1, 1 - u) * Math.PI * 0.86) + 0.02;
    const root = at(stem, u);
    const nrm = across(stem, u);
    const tip = add(root, [nrm[0] * side * long, nrm[1] * side * long + 0.13]);
    return { root, tip, side };
  });
  const [left, right] = [1, -1].map((s) =>
    branches.filter((b) => b.side === s),
  );
  return [
    soft([oval([0, 0.012], 0.1, 0.035, 14)], darker(color, 0.16)),
    strokes([stem], darker(color, 0.12), 0.035),
    ...[right!, left!].map((side, i) =>
      facets(
        side.map((b) => blade(b.root, b.tip, 0.036, 0.6)),
        i === 0 ? darker(color, 0.04) : color,
      ),
    ),
    strokes(
      branches.flatMap((b) =>
        [0.35, 0.55, 0.75].map((u) => {
          const p = mid(b.root, b.tip, u);
          return [
            [p[0] - 0.012, p[1] + 0.02] as Vec,
            [p[0] + 0.012, p[1] - 0.02] as Vec,
          ];
        }),
      ),
      darker(color, 0.17),
      0.008,
    ),
    strokes([stem.slice(4)], darker(color, 0.2), 0.012),
  ];
}

/** Dickinsonia, lying on the mat, seen low: ribs either side of a midline. */
export function dickinsonia(color = "#b98a72"): Element[] {
  const flat = 0.42;
  const edge = (t: number): Vec => {
    const r = 0.5 * (1 - 0.1 * libm.cos(t));
    return [r * libm.cos(t) * 1.02, r * libm.sin(t) * 0.84 * flat];
  };
  const loop = range(60, (i) => edge((i / 60) * TAU));
  const ribs = range(44, (i): Vec[] => {
    const t = ((i + 0.5) / 44) * TAU;
    const p = edge(t);
    const root: Vec = [lerp(-0.36, 0.33, (1 + libm.cos(t)) / 2), 0.012];
    return [root, mid(root, p, 0.5), mid(root, p, 0.965)];
  });
  return [
    soft([loop.map(([x, y]): Vec => [x, y - 0.03])], darker(color, 0.15)),
    soft([loop], color),
    strokes(ribs, darker(color, 0.13), 0.011),
    strokes(
      [
        [
          [-0.38, 0.012],
          [0, 0.016],
          [0.35, 0.012],
        ],
      ],
      darker(color, 0.2),
      0.016,
    ),
  ];
}

/** Kimberella, a slug-like animal under a soft shell, scraping the mat. */
export function kimberella(color = "#a8a06a"): Element[] {
  const foot: Vec[] = [
    [-0.46, 0.0],
    [-0.4, 0.07],
    [0, 0.09],
    [0.36, 0.08],
    [0.45, 0.02],
    [0.3, -0.01],
    [-0.3, -0.01],
  ];
  const shell: Vec[] = [
    [-0.37, 0.07],
    [-0.28, 0.2],
    [-0.05, 0.29],
    [0.18, 0.24],
    [0.33, 0.08],
    [0, 0.05],
  ];
  const snout = through(
    [
      [0.38, 0.05],
      [0.53, 0.07],
      [0.63, 0.0],
    ],
    6,
  );
  return [
    strokes([snout], darker(color, 0.1), 0.03),
    soft([foot], mix(color, "#e8d3b0", 0.55)),
    strokes(
      range(13, (i): Vec[] => {
        const x = -0.4 + i * 0.066;
        return [
          [x, 0.075],
          [x - 0.012, 0.02],
        ];
      }),
      darker(mix(color, "#e8d3b0", 0.4), 0.12),
      0.01,
    ),
    soft([shell], color),
    strokes(
      [
        [
          [-0.31, 0.12],
          [-0.05, 0.19],
          [0.26, 0.14],
        ],
        [
          [-0.24, 0.19],
          [-0.04, 0.245],
          [0.16, 0.2],
        ],
      ],
      lighter(color, 0.09),
      0.018,
    ),
  ];
}

// ----- The first shells, sponges and worms ---------------------------------------------------

/**
 * A shell coiled in a plane, its whorl growing by a constant factor each
 * turn, ribbed across. `mouth` is where its opening's middle is.
 */
function coil(
  c: Vec,
  r: number,
  grow: number,
  turns: number,
  start: number,
  color: string,
  rib: number,
): { readonly els: Element[]; readonly mouth: Vec } {
  const R = (a: number): number => r * libm.exp(-grow * a);
  const p = (a: number, k: number): Vec => spoke(c, R(a) * k, -a - start);
  const inner = libm.exp(-grow * TAU);
  const last = turns * TAU;
  const whorl = (a0: number, a1: number): Vec[] => [
    ...range(60, (i) => p(lerp(a0, a1, i / 59), 1)),
    ...range(60, (i) => p(lerp(a1, a0, i / 59), inner)),
  ];
  const ribs = range(Math.floor((last - 0.4) / rib), (i): Vec[] => {
    const a = 0.12 + i * rib;
    return [
      p(a, 0.98),
      p(a + 0.4 * rib, lerp(inner, 1, 0.5)),
      p(a + 0.1 * rib, lerp(inner, 1, 0.1)),
    ];
  });
  return {
    els: [
      ...range(Math.ceil(turns), (k) =>
        facets(
          [whorl(k * TAU, Math.min(last, (k + 1) * TAU))],
          k === 0 ? color : darker(color, 0.05 * k),
        ),
      ),
      strokes(ribs, darker(color, 0.14), 0.03 * r),
      strokes(
        [range(100, (i) => p(lerp(TAU, last, i / 99), 1))],
        darker(color, 0.22),
        0.035 * r,
      ),
    ],
    mouth: p(0, lerp(inner, 1, 0.5)),
  };
}

/** A little coiled shell, as the first mollusks' were, its mouth down. */
export function snailShell(color = "#d8b98a"): Element[] {
  const { els, mouth } = coil([-0.05, 0.3], 0.5, 0.17, 2.4, 0.35, color, 0.32);
  return [
    ...els,
    soft([oval(mouth, 0.17, 0.07, 16, -0.35)], darker(color, 0.25)),
  ];
}

/** A cluster of limy tubes of three ridges, as Anabarites built. */
export function tubes(color = "#e0d2b4"): Element[] {
  const all = [
    [-0.26, 0.62, -0.14],
    [0.24, 0.7, 0.16],
    [-0.08, 0.98, -0.04],
    [0.1, 0.5, 0.05],
  ] as const;
  return all.flatMap(([x, tall, lean]) => {
    const line: Vec[] = range(8, (i) => {
      const u = i / 7;
      return [0.45 * x + (0.55 * x + lean) * u, tall * u];
    });
    const half = (u: number): number => lerp(0.025, 0.085, u);
    const top = line.at(-1)!;
    const tilt = -libm.atan2(lean + 0.55 * x, tall);
    return [
      facets([sleeve(line, half)], color),
      strokes(
        [0.35, 0.8].map((s) =>
          range(8, (i): Vec => {
            const u = i / 7;
            return beside(line, u, half(u) * (1 - 2 * s));
          }),
        ),
        darker(color, 0.13),
        0.014,
      ),
      soft([oval(top, 0.088, 0.035, 14, tilt)], darker(color, 0.26)),
    ];
  });
}

/** An arrow worm, a small swimming hunter with grasping spines at its mouth. */
export function arrowWorm(color = "#dfb7a4"): Element[] {
  const line = through(
    [
      [-0.46, -0.02],
      [-0.15, 0.03],
      [0.2, -0.01],
      [0.46, 0.02],
    ],
    8,
  );
  return [
    soft(
      [
        [
          [-0.42, -0.02],
          [-0.55, 0.1],
          [-0.52, -0.02],
          [-0.55, -0.13],
        ],
        [
          [-0.26, 0.03],
          [-0.1, 0.11],
          [0.06, 0.04],
        ],
        [
          [-0.26, 0.0],
          [-0.1, -0.08],
          [0.06, 0.0],
        ],
      ],
      lighter(color, 0.05),
    ),
    soft([ribbon(line, (u) => lerp(0.02, 0.045, libm.sin(u * 2.6)))], color),
    strokes([line.slice(3, -2)], darker(color, 0.12), 0.014),
    strokes(
      [-1, 1].flatMap((s) =>
        range(3, (i): Vec[] => [
          [0.45, 0.02 + s * 0.02],
          [0.5 + 0.02 * i, 0.02 + s * (0.075 - 0.012 * i)],
          [0.56 + 0.015 * i, 0.02 + s * 0.02],
        ]),
      ),
      darker(color, 0.3),
      0.012,
    ),
    ...eye([0.42, 0.035], 0.014),
  ];
}

/** Vase sponges on one base, 1 tall, each open at its top and full of pores. */
export function sponge(color = "#d9a05b"): Element[] {
  const cups = [
    { x: 0.3, tall: 0.64, w: 0.15, lean: 0.12 },
    { x: -0.3, tall: 0.72, w: 0.16, lean: -0.13 },
    { x: 0, tall: 1, w: 0.2, lean: 0.02 },
  ];
  return cups.flatMap(({ x, tall, w, lean }, k) => {
    const c = k === 2 ? color : darker(color, 0.05);
    const line: Vec[] = range(9, (i) => {
      const u = i / 8;
      return [0.55 * x + (0.45 * x + lean) * u, (tall - 0.04) * u];
    });
    const half = (u: number): number =>
      w * (0.42 + 0.62 * libm.sin((0.12 + 0.72 * u) * Math.PI * 0.62));
    const top = line.at(-1)!;
    const tilt = -libm.atan2(0.45 * x + lean, tall);
    const pores = range(34, (i): [number, number, number] => {
      const u = 0.1 + 0.8 * hashed(i, 7 + k);
      const p = beside(line, u, half(u) * (1.7 * hashed(i, 17 + k) - 0.85));
      return [...p, 0.012 + 0.008 * hashed(i, 27 + k)];
    });
    return [
      facets([sleeve(line, half)], c),
      strokes(
        [0.86].map((s) =>
          range(9, (i): Vec => beside(line, i / 8, -half(i / 8) * s)),
        ),
        darker(c, 0.08),
        0.035,
      ),
      dots(pores, darker(c, 0.15)),
      soft([oval(top, half(1) * 1.02, half(1) * 0.36, 18, tilt)], lighter(c)),
      soft(
        [oval(top, half(1) * 0.74, half(1) * 0.23, 18, tilt)],
        darker(c, 0.25),
      ),
    ];
  });
}

/** A lamp shell on its stalk: two valves with growth lines, a fringe between. */
export function lampShell(color = "#c9775c"): Element[] {
  const valve = (side: 1 | -1): Vec[] => [
    [0, 0.4],
    [side * 0.2, 0.5],
    [side * 0.27, 0.72],
    [side * 0.2, 0.93],
    [side * 0.05, 1.0],
  ];
  const lines = (side: 1 | -1): Vec[][] =>
    [0.3, 0.52, 0.74].map((k): Vec[] => [
      [side * 0.03, 0.42 + 0.56 * k],
      [side * (0.05 + 0.2 * k), 0.4 + 0.44 * k],
      [side * (0.02 + 0.1 * k), 0.4 + 0.12 * k],
    ]);
  return [
    strokes(
      [
        [
          [0.04, 0],
          [-0.03, 0.2],
          [0, 0.44],
        ],
      ],
      mix(color, "#e9c7a6", 0.6),
      0.055,
    ),
    strokes(
      range(9, (i): Vec[] => {
        const x = lerp(-0.12, 0.12, i / 8);
        return [
          [0.7 * x, 0.9],
          [1.15 * x, 1.1 - 2.2 * x * x],
        ];
      }),
      mix(color, "#f0dcc4", 0.7),
      0.014,
    ),
    soft([valve(-1)], darker(color, 0.07)),
    soft([valve(1)], color),
    strokes(lines(1), darker(color, 0.13), 0.014),
    strokes(lines(-1), darker(color, 0.18), 0.014),
  ];
}

/**
 * A priapulid worm in its burrow, head up: a ringed trunk down the line
 * it is given, and its spiny snout out of the top.
 */
export function burrowWorm(
  line: readonly Vec[],
  half: number,
  color = "#c97a86",
): Element[] {
  const top = line.at(-1)!;
  const n = across(line, 1);
  const out: Vec = [n[1], -n[0]];
  const head = range(6, (i) =>
    add(top, [out[0] * half * 0.62 * i, out[1] * half * 0.62 * i]),
  );
  const snout = (u: number): number =>
    half * (0.8 + 0.45 * libm.sin(u * Math.PI) - 0.25 * u);
  return [
    soft([ribbon(line, (u) => half * lerp(0.7, 1, Math.min(1, 3 * u)))], color),
    strokes(
      range(Math.round(line.length * 0.9), (i): Vec[] => {
        const u = (i + 1) / (line.length * 0.9 + 1);
        return [
          beside(line, u, half * 0.85),
          at(line, u),
          beside(line, u, -half * 0.85),
        ];
      }),
      darker(color, 0.12),
      0.24 * half,
    ),
    soft([ribbon(head, snout)], lighter(color, 0.05)),
    strokes(
      range(4, (r) =>
        range(5, (j): Vec[] => {
          const u = 0.2 + 0.2 * r;
          const s = (j - 2) / 2;
          const p = beside(head, u, s * snout(u) * 0.95);
          return [
            p,
            add(p, [
              n[0] * s * half * 0.32 - out[0] * half * 0.22,
              n[1] * s * half * 0.32 - out[1] * half * 0.22,
            ]),
          ];
        }),
      ).flat(),
      darker(color, 0.25),
      0.16 * half,
    ),
  ];
}

// ----- The explosion -------------------------------------------------------------------------

/** A trilobite seen from above its near side, crawling right. */
export function trilobite(color = "#b5653f"): Element[] {
  const low = 0.6;
  const q = (x: number, y: number, up = 0): Vec => [x, y * low + up];
  const wide = (x: number): number =>
    x > 0.2 ? 0.3 : 0.3 - 0.3 * libm.pow((0.2 - x) / 0.68, 2.1);
  const axis = (x: number): number =>
    x > 0.2 ? 0.105 : lerp(0.1, 0.03, (0.2 - x) / 0.62);
  const dark = darker(color, 0.14);
  const n = 11;
  const segs = range(n, (i) => {
    const x0 = lerp(0.2, -0.27, i / n);
    const x1 = lerp(0.2, -0.27, (i + 1) / n);
    return { x0, x1 };
  });
  const rib = (side: 1 | -1) =>
    segs.map(({ x0, x1 }): Vec[] => [
      q(x0, 0),
      q(x0 - 0.012, side * wide(x0) * 0.9),
      q(x1 - 0.035, side * (wide(x1) + 0.028)),
      q(x1 - 0.008, side * wide(x1) * 0.88),
      q(x1, 0),
    ]);
  const headLoop: Vec[] = [
    ...range(15, (i) => {
      const a = lerp(-Math.PI / 2, Math.PI / 2, i / 14);
      return q(0.2 + 0.27 * libm.cos(a), 0.325 * libm.sin(a));
    }),
    q(-0.06, 0.375),
    q(0.12, 0.27),
    q(0.19, 0.12),
    q(0.19, -0.12),
    q(0.12, -0.27),
    q(-0.06, -0.375),
  ];
  const tail: Vec[] = [
    q(-0.27, wide(-0.27) * 0.94),
    q(-0.38, 0.13),
    q(-0.46, 0),
    q(-0.38, -0.13),
    q(-0.27, -wide(-0.27) * 0.94),
  ];
  const legs = range(9, (i): Vec[] => {
    const x = lerp(0.24, -0.26, i / 8);
    const w = wide(Math.min(x, 0.2));
    return [q(x, -w * 0.8), q(x + 0.02, -w - 0.06), q(x - 0.015, -w - 0.13)];
  });
  const feelers = [1, -1].map((s): Vec[] =>
    through(
      [q(0.44, s * 0.06), q(0.58, s * 0.13, 0.03), q(0.74, s * 0.24, 0.02)],
      6,
    ),
  );
  return [
    strokes(legs, darker(color, 0.2), 0.018),
    strokes(feelers, dark, 0.014),
    facets([tail], darker(color, 0.04)),
    facets(rib(1), color),
    facets(rib(-1), darker(color, 0.05)),
    facets([headLoop], color),
    strokes(
      ([1, -1] as const).flatMap((s) =>
        segs.map(({ x1 }): Vec[] => [
          q(x1, s * axis(x1)),
          q(x1 - 0.006, s * wide(x1) * 0.6),
          q(x1 - 0.028, s * wide(x1) * 0.98),
        ]),
      ),
      dark,
      0.01,
    ),
    // The raised middle lobe, from the head's bulge to the tail.
    soft(
      [
        [
          ...range(10, (i) => {
            const x = lerp(0.41, -0.41, i / 9);
            return q(x, i === 0 ? 0.075 : axis(x), 0.026);
          }),
          ...range(10, (i) => {
            const x = lerp(-0.41, 0.41, i / 9);
            return q(x, i === 9 ? -0.075 : -axis(x), 0.012);
          }),
        ],
      ],
      lighter(color, 0.065),
    ),
    strokes(
      range(n + 3, (i): Vec[] => {
        const x = lerp(0.2, -0.38, i / (n + 2));
        return [
          q(x, axis(x) * 0.92, 0.024),
          q(x - 0.012, 0, 0.02),
          q(x, -axis(x) * 0.92, 0.014),
        ];
      }),
      darker(color, 0.06),
      0.011,
    ),
    // Eyes, a crescent of lenses on each cheek.
    soft(
      [1, -1].map((s) =>
        oval(q(0.28, s * 0.185, 0.02), 0.058, 0.03, 14, 0.25 * s),
      ),
      EYE,
    ),
    strokes(
      [1, -1].map((s): Vec[] => [
        q(0.245, s * 0.185, 0.036),
        q(0.28, s * 0.185, 0.043),
        q(0.31, s * 0.185, 0.038),
      ]),
      lighter(color, 0.12),
      0.01,
    ),
  ];
}

/** Anomalocaris, swimming right by the flaps down its sides. */
export function anomalocaris(color = "#c8553d"): Element[] {
  const spine = through(
    [
      [0.34, 0.03],
      [0.15, 0.05],
      [-0.15, 0.03],
      [-0.42, 0.035],
    ],
    10,
  );
  const n = 13;
  const flap = (i: number, side: 1 | -1) => {
    const u = (i + 0.4) / n;
    const long = 0.05 + 0.2 * libm.sin((0.12 + 0.78 * u) * Math.PI * 0.78);
    const root = at(spine, 0.06 + 0.9 * u);
    const wave = 0.05 * libm.sin(1.25 * i);
    return side === -1
      ? ([
          add(root, [0.045, -0.015]),
          add(root, [0.0, -0.55 * long]),
          add(root, [-0.085 - wave, -long]),
          add(root, [-0.075, -0.5 * long]),
          add(root, [-0.04, 0]),
        ] as Vec[])
      : ([
          add(root, [0.03, 0.03]),
          add(root, [-0.02, 0.4 * long + 0.03]),
          add(root, [-0.1 + wave, 0.62 * long + 0.035]),
          add(root, [-0.07, 0.3 * long + 0.02]),
          add(root, [-0.04, 0.02]),
        ] as Vec[]);
  };
  const body = ribbon(
    spine,
    (u) => 0.078 * libm.sin((0.3 + 0.56 * u) * Math.PI),
  );
  const arm = (dx: number, dy: number): Vec[] =>
    through(
      [
        [0.36 + dx, -0.01 + dy],
        [0.49 + dx, 0.035 + dy],
        [0.6 + dx, -0.03 + dy],
        [0.62 + dx, -0.14 + dy],
        [0.545 + dx, -0.195 + dy],
      ],
      7,
    );
  const armEls = (line: Vec[], c: string): Element[] => {
    const half = (u: number): number => lerp(0.032, 0.008, u);
    return [
      facets(
        range(11, (i) => {
          const u = 0.14 + 0.076 * i;
          const root = beside(line, u, -half(u) * 0.6);
          const nrm = across(line, u);
          const long = 0.062 * (i % 2 === 0 ? 1 : 0.62) * (1 - 0.35 * u);
          return [
            add(root, [-nrm[1] * 0.012, nrm[0] * 0.012]),
            add(root, [-nrm[0] * long - 0.012, -nrm[1] * long]),
            add(root, [nrm[1] * 0.012, -nrm[0] * 0.012]),
          ];
        }),
        darker(c, 0.16),
      ),
      soft([ribbon(line, half)], c),
      strokes(
        range(12, (i): Vec[] => {
          const u = 0.08 + 0.074 * i;
          return [
            beside(line, u, half(u) * 0.9),
            beside(line, u, -half(u) * 0.9),
          ];
        }),
        darker(c, 0.15),
        0.009,
      ),
    ];
  };
  const fan = (side: 1 | -1) =>
    [0, 1, 2].map((i) =>
      blade(
        [-0.39 - 0.02 * i, 0.035],
        [-0.55 - 0.035 * i, 0.035 + side * (0.2 - 0.06 * i)],
        0.027,
      ),
    );
  const near = range(n, (i) => flap(n - 1 - i, -1));
  return [
    facets(fan(1), darker(color, 0.1)),
    soft(
      range(n, (i) => flap(n - 1 - i, 1)),
      darker(color, 0.12),
    ),
    ...armEls(arm(-0.03, 0.03), darker(color, 0.08)),
    soft([body], color),
    facets(fan(-1), darker(color, 0.03)),
    // Each flap laps over the one behind it.
    ...near.flatMap((f, i) => [
      soft([f], i % 2 === 0 ? lighter(color, 0.03) : lighter(color, 0.055)),
      strokes([[f[0]!, f[1]!, f[2]!]], darker(color, 0.08), 0.01),
    ]),
    strokes(
      [range(12, (i) => beside(spine, 0.06 + 0.075 * i, -0.036))],
      lighter(color, 0.13),
      0.016,
    ),
    ...armEls(arm(0, 0), color),
    // Large eyes on stalks.
    strokes(
      [
        [
          [0.3, 0.06],
          [0.31, 0.14],
        ],
      ],
      darker(color, 0.05),
      0.045,
    ),
    dots([[0.313, 0.155, 0.05]], EYE),
    dots(
      range(12, (i): [number, number, number] => {
        const a = (i / 12) * TAU;
        return [...spoke([0.313, 0.155], 0.032, a), 0.0065];
      }),
      "#8a6a5c",
    ),
    dots([[0.33, 0.172, 0.013]], GLINT),
  ];
}

/** An early fish or a lancelet's kin: a ribbon body with chevrons of muscle. */
function chordate(
  color: string,
  o: {
    readonly deep: number;
    readonly fin: number;
    readonly gills: number;
    readonly feelers: boolean;
  },
): Element[] {
  const spine = through(
    [
      [0.44, 0.0],
      [0.16, 0.025],
      [-0.16, -0.012],
      [-0.48, 0.02],
    ],
    10,
  );
  const half = (u: number): number =>
    o.deep * libm.pow(libm.sin((0.16 + 0.8 * u) * Math.PI), 0.7);
  const fin: Vec[] = [
    ...range(9, (i): Vec => {
      const u = 0.24 + 0.095 * i;
      return beside(
        spine,
        Math.min(1, u),
        -(half(u) + o.fin * libm.sin(((i + 0.6) / 9.2) * Math.PI)),
      );
    }),
    ...range(5, (i): Vec => beside(spine, 1 - 0.17 * i, 0)),
  ];
  const chevrons = range(17, (i): Vec[] => {
    const u = 0.3 + 0.038 * i;
    const h = half(u) * 0.86;
    return [
      beside(spine, u + 0.035, -h),
      beside(spine, u - 0.015, 0),
      beside(spine, u + 0.035, h),
    ];
  });
  return [
    soft([fin], lighter(color, 0.06)),
    ...(o.feelers
      ? [
          strokes(
            [
              [
                [0.43, 0.02],
                [0.5, 0.05],
                [0.56, 0.035],
              ],
              [
                [0.43, 0.005],
                [0.5, 0.0],
                [0.55, -0.03],
              ],
            ],
            darker(color, 0.08),
            0.014,
          ),
        ]
      : []),
    soft([ribbon(spine, half)], color),
    soft(
      [
        [
          ...range(9, (i): Vec =>
            beside(spine, 0.06 + 0.11 * i, half(0.06 + 0.11 * i) * 0.97),
          ),
          ...range(9, (i): Vec =>
            beside(spine, 0.94 - 0.11 * i, half(0.94 - 0.11 * i) * 0.45),
          ),
        ],
      ],
      lighter(color, 0.09),
    ),
    strokes(chevrons, darker(color, 0.12), 0.011),
    strokes(
      range(o.gills, (i): Vec[] => {
        const u = 0.13 + 0.03 * i;
        return [
          beside(spine, u, half(u) * 0.05),
          beside(spine, u + 0.006, half(u) * 0.75),
        ];
      }),
      darker(color, 0.2),
      0.014,
    ),
  ];
}

/** Haikouichthys, among the first fish: eyes, gills and a fin, and no jaw. */
export const firstFish = (color = "#7f9fb8"): Element[] => [
  ...chordate(color, { deep: 0.105, fin: 0.075, gills: 6, feelers: false }),
  ...eye([0.375, 0.03], 0.026),
];
/** Pikaia, a kin of every animal with a backbone, flat and without eyes. */
export const pikaia = (color = "#c9a24f"): Element[] =>
  chordate(color, { deep: 0.085, fin: 0.03, gills: 0, feelers: true });

/** A comb jelly, eight rows of beating combs down a clear body. */
export function combJelly(color = "#c3a6dd"): Element[] {
  const wide = (v: number): number =>
    0.36 * libm.pow(libm.sin((0.1 + 0.9 * v) * Math.PI * 0.94), 0.62);
  const y = (v: number): number => lerp(0.5, -0.42, v);
  const loop: Vec[] = [
    ...range(14, (i): Vec => [wide(i / 13), y(i / 13)]),
    ...range(14, (i): Vec => [-wide(1 - i / 13), y(1 - i / 13)]),
  ];
  const rows = [-0.86, -0.52, -0.17, 0.17, 0.52, 0.86];
  return [
    soft([loop], color, { opacity: 0.72 }),
    soft(
      [
        [
          [-0.07, -0.4],
          [-0.1, -0.1],
          [0, 0.16],
          [0.1, -0.1],
          [0.07, -0.4],
        ],
      ],
      lighter(color, 0.08),
      { opacity: 0.8 },
    ),
    ...rows.map((s, k) =>
      strokes(
        range(15, (i): Vec[] => {
          const v = 0.09 + 0.057 * i;
          const x = s * wide(v);
          const w = 0.034 * Math.sqrt(1.05 - s * s);
          return [
            [x - w, y(v)],
            [x + w, y(v)],
          ];
        }),
        ["#e58fb2", "#f0c069", "#8fd0c0", "#7fb4e8", "#e0a2dc", "#f09a7c"][k]!,
        0.024,
      ),
    ),
    strokes(
      [
        [
          [-0.13, -0.42],
          [0, -0.46],
          [0.13, -0.42],
        ],
      ],
      darker(color, 0.12),
      0.024,
    ),
  ];
}

/** An anemone's kin, 1 tall, its crown of feathered arms round its mouth. */
export function anemone(color = "#d9748a"): Element[] {
  const arms = range(13, (i) => {
    const s = (i - 6) / 6;
    const root: Vec = [0.17 * s, 0.46 + 0.02 * (1 - s * s)];
    const tip: Vec = [0.45 * s, 0.98 - 0.26 * s * s + 0.03 * libm.sin(3 * i)];
    return {
      line: through([root, [root[0] + 0.12 * s, 0.7], tip], 7),
      back: i % 2 === 0,
    };
  });
  const paint = (back: boolean, c: string): Element =>
    soft(
      arms
        .filter((a) => a.back === back)
        .map((a) => ribbon(a.line, (u) => lerp(0.032, 0.014, u))),
      c,
    );
  return [
    paint(true, darker(color, 0.06)),
    soft(
      [
        [
          [-0.2, 0],
          [-0.14, 0.12],
          [-0.15, 0.32],
          [-0.2, 0.47],
          [0, 0.52],
          [0.2, 0.47],
          [0.15, 0.32],
          [0.14, 0.12],
          [0.2, 0],
        ],
      ],
      color,
    ),
    strokes(
      [-0.1, -0.035, 0.035, 0.1].map((x): Vec[] => [
        [1.3 * x, 0.02],
        [x, 0.2],
        [1.3 * x, 0.46],
      ]),
      darker(color, 0.1),
      0.014,
    ),
    soft([oval([0, 0.475], 0.19, 0.045, 18)], darker(color, 0.17)),
    paint(false, lighter(color, 0.06)),
  ];
}

/** Hallucigenia, walking right on its soft legs, its spines up. */
export function hallucigenia(color = "#8f7bb5"): Element[] {
  const spine = through(
    [
      [-0.46, 0.21],
      [-0.2, 0.23],
      [0.1, 0.235],
      [0.3, 0.27],
      [0.47, 0.35],
    ],
    8,
  );
  const n = 7;
  const legs = (far: boolean) =>
    range(n, (i): Vec[] => {
      const u = 0.07 + 0.115 * i + (far ? 0.035 : 0);
      const p = at(spine, u);
      const step = 0.045 * libm.sin(2.1 * i + (far ? 1.5 : 0));
      return [p, [p[0] + 0.03 + 0.5 * step, 0.11], [p[0] + step, 0.0]];
    });
  const spines = (far: boolean) =>
    range(n, (i): Vec[] => {
      const u = 0.06 + 0.115 * i + (far ? 0.04 : 0);
      const root = beside(spine, u, 0.03);
      const tip = add(root, [-0.05 + 0.022 * i + (far ? 0.04 : 0), 0.33]);
      return [add(root, [-0.017, 0]), tip, add(root, [0.017, 0])];
    });
  return [
    strokes(legs(true), darker(color, 0.12), 0.024),
    facets(spines(true), mix(color, "#d9cba8", 0.5)),
    soft(
      [
        ribbon(
          spine,
          (u) => (u > 0.86 ? 0.036 : 0.042) * (0.75 + 0.35 * libm.sin(u * 2.9)),
        ),
      ],
      color,
    ),
    strokes(
      range(24, (i): Vec[] => {
        const u = 0.05 + 0.034 * i;
        return [beside(spine, u, 0.036), beside(spine, u, -0.036)];
      }),
      darker(color, 0.09),
      0.009,
    ),
    facets(spines(false), mix(color, "#efe2c2", 0.75)),
    strokes(legs(false), lighter(color, 0.03), 0.026),
    dots([[0.455, 0.352, 0.012]], EYE),
  ];
}

/** A bristle worm, each segment with its bundle of bristles. */
export function bristleWorm(color = "#c2674f"): Element[] {
  const spine = through(
    [
      [-0.48, 0.09],
      [-0.22, 0.13],
      [0.02, 0.08],
      [0.26, 0.12],
      [0.46, 0.1],
    ],
    8,
  );
  const half = (u: number): number =>
    0.058 * libm.pow(libm.sin((0.1 + 0.8 * u) * Math.PI), 0.6);
  const bristles = (side: 1 | -1) =>
    range(19, (i) => {
      const u = 0.06 + 0.049 * i;
      const root = beside(spine, u, side * half(u) * 0.6);
      return [-0.05, -0.025, 0].map((dx): Vec[] => [
        root,
        add(root, [dx - 0.02, side * (0.095 + 0.2 * dx)]),
      ]);
    }).flat();
  return [
    strokes(bristles(1), "#d8b36a", 0.011),
    soft([ribbon(spine, half)], color),
    strokes(
      range(20, (i): Vec[] => {
        const u = 0.05 + 0.047 * i;
        return [
          beside(spine, u, half(u) * 0.95),
          beside(spine, u, -half(u) * 0.95),
        ];
      }),
      darker(color, 0.12),
      0.012,
    ),
    strokes(bristles(-1), "#e8c983", 0.011),
    strokes(
      [
        [
          [0.46, 0.11],
          [0.53, 0.17],
        ],
        [
          [0.46, 0.1],
          [0.55, 0.1],
        ],
      ],
      darker(color, 0.05),
      0.016,
    ),
  ];
}

/** Horseshoe worms, 1 tall, each in its tube with its crown of arms out. */
export function horseshoeWorms(color = "#e39a5c"): Element[] {
  const all = [
    [-0.3, 0.55, -0.12],
    [0.3, 0.62, 0.1],
    [0, 0.78, 0],
  ] as const;
  return all.flatMap(([x, tall, lean]) => {
    const line: Vec[] = range(7, (i) => [
      0.6 * x + (0.4 * x + lean) * (i / 6),
      tall * (i / 6),
    ]);
    const top = line.at(-1)!;
    return [
      strokes(
        range(11, (i): Vec[] => {
          const s = (i - 5) / 5;
          return [
            [top[0] + 0.05 * s, top[1]],
            [top[0] + 0.12 * s, top[1] + 0.1],
            [top[0] + 0.19 * s, top[1] + 0.22 - 0.08 * s * s],
          ];
        }),
        color,
        0.026,
      ),
      facets([sleeve(line, (u) => lerp(0.045, 0.062, u))], "#a08a72"),
      strokes(
        [0.25, 0.5, 0.75].map((u): Vec[] => [
          beside(line, u, 0.05),
          beside(line, u, -0.05),
        ]),
        darker("#a08a72", 0.12),
        0.014,
      ),
      soft([oval(top, 0.066, 0.026, 12)], darker(color, 0.12)),
    ];
  });
}

/** A horsehair worm's kin, long and thin, half coiled on the seabed. */
export function horsehairWorm(color = "#5f8f86"): Element[] {
  const line = through(
    [
      [-0.5, 0.05],
      [-0.28, 0.17],
      [-0.06, 0.05],
      [0.14, 0.02],
      [0.27, 0.13],
      [0.13, 0.25],
      [0.02, 0.14],
      [0.2, 0.05],
      [0.48, 0.1],
    ],
    8,
  );
  return [
    soft([ribbon(line, () => 0.034)], darker(color, 0.12)),
    strokes([line], color, 0.044),
    strokes(
      range(30, (i): Vec[] => {
        const u = 0.03 + 0.0325 * i;
        return [beside(line, u, 0.02), beside(line, u, -0.02)];
      }),
      lighter(color, 0.09),
      0.009,
    ),
    dots([[0.475, 0.115, 0.012]], EYE),
  ];
}

/** Sirilorica, a kin of the brush heads: a body in a sheath of long plates. */
export function sirilorica(color = "#b9699b"): Element[] {
  const wide = (x: number): number =>
    0.155 * libm.pow(libm.sin(((x + 0.52) / 0.86) * Math.PI * 0.8 + 0.3), 0.7);
  const xs = range(10, (i) => lerp(-0.48, 0.2, i / 9));
  const edge = (k: number): Vec[] => xs.map((x): Vec => [x, k * wide(x)]);
  return [
    strokes(
      range(9, (i): Vec[] => {
        const s = (i - 4) / 4;
        return [
          [0.32, 0.05 * s],
          [0.42, 0.13 * s],
          [0.36, 0.22 * s],
        ];
      }),
      darker(color, 0.16),
      0.016,
    ),
    soft(
      [
        [
          [0.15, 0.1],
          [0.3, 0.075],
          [0.43, 0.03],
          [0.43, -0.03],
          [0.3, -0.075],
          [0.15, -0.1],
        ],
      ],
      lighter(color, 0.1),
    ),
    soft([[...edge(1), ...edge(-1).reverse()]], color),
    strokes(
      [-0.62, -0.2, 0.2, 0.62].map((k) => edge(k)),
      darker(color, 0.13),
      0.014,
    ),
    facets(
      range(5, (i): Vec[] => {
        const y = 0.125 * ((i - 2) / 2);
        return [
          [0.17, y - 0.032],
          [0.27, y * 1.05],
          [0.17, y + 0.032],
        ];
      }),
      darker(color, 0.07),
    ),
  ];
}

/** An acorn worm, down the line it is given: proboscis, collar and trunk. */
export function acornWorm(
  line: readonly Vec[],
  half: number,
  color = "#d99a4e",
): Element[] {
  const from = (a: number, b: number, n = 9): Vec[] =>
    range(n, (i) => at(line, lerp(a, b, i / (n - 1))));
  return [
    soft(
      [
        ribbon(
          from(0, 0.85, 24),
          (u) => half * lerp(0.6, 0.95, Math.min(1, 2 * u)),
        ),
      ],
      lighter(color, 0.05),
    ),
    dots(
      range(9, (i): [number, number, number] => [
        ...beside(line, 0.5 + 0.034 * i, half * 0.4),
        half * 0.17,
      ]),
      darker(color, 0.2),
    ),
    soft([ribbon(from(0.8, 0.88), () => half * 1.12)], darker(color, 0.09)),
    soft(
      [
        ribbon(
          from(0.88, 1),
          (u) => half * (0.5 + 0.75 * libm.sin(lerp(0.1, 0.85, u) * Math.PI)),
        ),
      ],
      color,
    ),
  ];
}

/** Helicoplacus, 1 tall, an early kin of the sea stars, plated in a spiral. */
export function helicoplacus(color = "#cc8a5a"): Element[] {
  const wide = (v: number): number =>
    0.24 * libm.pow(libm.sin((0.06 + 0.88 * v) * Math.PI), 0.8);
  const edge = (s: number): Vec[] =>
    range(14, (i): Vec => [s * wide(i / 13), i / 13]);
  const turnsOf = range(10, (i): Vec[] => {
    const v = 0.03 + 0.092 * i;
    const [a, b] = [v, Math.min(0.985, v + 0.13)];
    return [
      [-wide(a) * 0.98, a],
      [0, lerp(a, b, 0.3)],
      [wide(b) * 0.98, b],
    ];
  });
  return [
    soft([[...edge(-1), ...edge(1).reverse()]], color),
    strokes(turnsOf, darker(color, 0.15), 0.017),
    dots(
      turnsOf
        .slice(0, -1)
        .flatMap(([a, , c], i) =>
          range(4, (k): [number, number, number] => [
            ...add(mid(a!, c!, 0.2 + 0.2 * k), [
              0,
              0.035 - 0.012 * libm.sin(k),
            ]),
            0.014 + 0.004 * (i % 2),
          ]),
        ),
      lighter(color, 0.09),
    ),
  ];
}

/** A water bear, eight stubby legs, seen under a lens. */
export function waterBear(color = "#a7b3a0"): Element[] {
  const leg = (x: number, far: boolean): Vec[] => [
    [x - 0.06, -0.02],
    [x - 0.05 + (far ? 0.03 : 0), -0.21 + (far ? 0.03 : 0)],
    [x + 0.0 + (far ? 0.03 : 0), -0.24 + (far ? 0.03 : 0)],
    [x + 0.045 + (far ? 0.03 : 0), -0.21 + (far ? 0.03 : 0)],
    [x + 0.06, -0.02],
  ];
  const xs = [-0.33, -0.12, 0.09, 0.28];
  return [
    soft(
      xs.map((x) => leg(x + 0.07, true)),
      darker(color, 0.12),
    ),
    soft(
      [
        [
          [0.47, 0.0],
          [0.4, 0.12],
          [0.2, 0.2],
          [-0.12, 0.22],
          [-0.38, 0.13],
          [-0.46, -0.03],
          [-0.3, -0.11],
          [0.1, -0.12],
          [0.38, -0.09],
        ],
      ],
      color,
    ),
    strokes(
      [-0.24, -0.02, 0.18].map((x): Vec[] => [
        [x, 0.2],
        [x + 0.025, 0.05],
        [x, -0.1],
      ]),
      darker(color, 0.12),
      0.018,
    ),
    soft(
      xs.map((x) => leg(x, false)),
      lighter(color, 0.05),
    ),
    strokes(
      xs.flatMap((x) =>
        [-0.03, 0, 0.03].map((d): Vec[] => [
          [x + d, -0.235],
          [x + 1.5 * d + 0.012, -0.29],
        ]),
      ),
      darker(color, 0.25),
      0.013,
    ),
    dots([[0.37, 0.055, 0.02]], EYE),
  ];
}

// ----- The Burgess Shale -----------------------------------------------------------------------

/** Opabinia, five eyes and a clawed trunk, swimming right. */
export function opabinia(color = "#6d9a78"): Element[] {
  const spine = through(
    [
      [0.24, 0.06],
      [0, 0.07],
      [-0.24, 0.04],
      [-0.42, 0.06],
    ],
    10,
  );
  const half = (u: number): number =>
    0.072 * libm.sin((0.32 + 0.52 * u) * Math.PI);
  const n = 11;
  const lobes = range(n, (k) => {
    const i = n - 1 - k;
    const u = (i + 0.5) / n;
    const root = at(spine, u);
    const long = 0.075 + 0.07 * libm.sin((0.2 + 0.7 * u) * Math.PI);
    return [
      add(root, [0.03, -0.03]),
      add(root, [0.012, -0.03 - long]),
      add(root, [-0.05, -0.02 - long * 0.9]),
      add(root, [-0.035, -0.02]),
    ] as Vec[];
  });
  const trunk = through(
    [
      [0.25, 0.02],
      [0.33, -0.05],
      [0.43, -0.07],
      [0.52, 0.0],
      [0.585, 0.06],
    ],
    7,
  );
  return [
    facets(
      ([1, -1] as const).flatMap((s) =>
        [0, 1, 2].map((i) =>
          blade(
            [-0.38 - 0.025 * i, 0.055],
            [-0.47 - 0.035 * i, 0.06 + s * (0.15 - 0.035 * i)],
            0.023,
          ),
        ),
      ),
      darker(color, 0.06),
    ),
    soft([ribbon(spine, half)], color),
    ...lobes.map((l, i) =>
      soft([l], i % 2 === 0 ? lighter(color, 0.04) : lighter(color, 0.075)),
    ),
    strokes(
      range(n + 1, (i): Vec[] => {
        const u = 0.04 + 0.083 * i;
        return [
          beside(spine, u, -half(u) * 0.9),
          beside(spine, u, half(u) * 0.4),
        ];
      }),
      darker(color, 0.1),
      0.01,
    ),
    soft([ribbon(trunk, (u) => lerp(0.032, 0.02, u))], lighter(color, 0.02)),
    strokes(
      range(15, (i): Vec[] => {
        const u = 0.07 + 0.058 * i;
        return [beside(trunk, u, 0.022), beside(trunk, u, -0.022)];
      }),
      darker(color, 0.11),
      0.008,
    ),
    facets(
      [
        [
          [0.575, 0.075],
          [0.6, 0.14],
          [0.655, 0.155],
          [0.615, 0.1],
          [0.605, 0.06],
        ],
        [
          [0.6, 0.035],
          [0.665, 0.03],
          [0.7, 0.075],
          [0.65, 0.065],
          [0.605, 0.07],
        ],
      ],
      darker(color, 0.1),
    ),
    // Five eyes on short stalks.
    ...(
      [
        [0.15, 0.17],
        [0.2, 0.2],
        [0.255, 0.185],
        [0.185, 0.145],
        [0.255, 0.13],
      ] as Vec[]
    ).flatMap((p) => [
      strokes([[mid(p, [0.2, 0.08], 0.7), p]], darker(color, 0.04), 0.022),
      ...eye(p, 0.026),
    ]),
  ];
}

/** Wiwaxia, a slug-like animal in a coat of scales, long spines along its back. */
export function wiwaxia(color = "#c4a24a"): Element[] {
  const dome = (x: number): number =>
    0.34 * Math.sqrt(Math.max(0, 1 - (x / 0.47) * (x / 0.47)));
  const scales = range(5, (r) =>
    range(11 - r, (i) => {
      const s = (i + 0.5 + (r % 2) * 0.12) / (11 - r);
      const x = lerp(-0.43 + 0.035 * r, 0.41 - 0.035 * r, s);
      const y = 0.035 + (r / 5.2) * dome(x) * 1.02;
      return blade([x + 0.035, y + 0.05], [x - 0.055, y - 0.022], 0.034, 0.5);
    }),
  );
  const spines = (far: boolean) =>
    range(6, (i) => {
      const x = lerp(-0.3, 0.26, i / 5) + (far ? 0.04 : 0);
      const root: Vec = [x, dome(x) * 0.86];
      const lean = 0.42 * x - 0.05 + (far ? 0.05 : 0);
      return blade(root, add(root, [lean, 0.33 - 0.5 * x * x]), 0.024, 0.35);
    });
  return [
    facets(spines(true), darker(color, 0.12)),
    soft(
      [
        [
          [-0.46, 0.0],
          ...range(11, (i): Vec => {
            const x = lerp(-0.45, 0.45, i / 10);
            return [x, dome(x) + 0.02];
          }),
          [0.46, 0.0],
        ],
      ],
      darker(color, 0.1),
    ),
    ...scales.flatMap((row, r) => [
      facets(row, r % 2 === 0 ? color : lighter(color, 0.045)),
      strokes(
        row.map((b): Vec[] => [mid(b[0]!, b[0]!), b[8]!]),
        darker(color, 0.09),
        0.008,
      ),
    ]),
    facets(spines(false), lighter(color, 0.09)),
    strokes(
      spines(false).map((b): Vec[] => [b[1]!, b[7]!]),
      darker(color, 0.05),
      0.008,
    ),
    strokes(
      [
        [
          [-0.44, 0.0],
          [0, -0.012],
          [0.44, 0.0],
        ],
      ],
      mix(color, "#e9d3b4", 0.7),
      0.035,
    ),
  ];
}

/** Gogia, a stalked kin of the sea stars and sea lilies, 1 tall. */
export function gogia(color = "#cc8a5a"): Element[] {
  const stalk = through(
    [
      [0, 0],
      [0.025, 0.16],
      [0, 0.34],
    ],
    8,
  );
  const arms = range(9, (i) => {
    const s = (i - 4) / 4;
    return range(19, (j): Vec => {
      const u = j / 18;
      return [
        0.11 * s + 0.3 * s * u + 0.022 * libm.sin(u * 13 + i),
        0.62 - 0.03 * s * s + (0.38 - 0.13 * s * s) * u,
      ];
    });
  });
  const cup: Vec[] = [
    [-0.05, 0.33],
    [-0.15, 0.42],
    [-0.17, 0.54],
    [-0.12, 0.64],
    [0.12, 0.64],
    [0.17, 0.54],
    [0.15, 0.42],
    [0.05, 0.33],
  ];
  return [
    soft([ribbon(stalk, (u) => lerp(0.055, 0.045, u))], darker(color, 0.05)),
    dots(
      range(16, (i): [number, number, number] => [
        ...beside(stalk, 0.04 + 0.06 * i, 0.026 * (i % 2 === 0 ? 1 : -1)),
        0.016,
      ]),
      lighter(color, 0.08),
    ),
    strokes(arms, darker(color, 0.04), 0.03),
    strokes(arms, lighter(color, 0.1), 0.01),
    soft([cup], color),
    ...range(4, (r) =>
      facets(
        range(4, (i) => {
          const y = 0.385 + 0.068 * r;
          const w = 0.1 + 0.045 * libm.sin((0.5 + r) * 0.75);
          const x = lerp(-w, w, (i + 0.5 + (r % 2 === 0 ? -0.14 : 0.14)) / 4);
          return range(6, (k) => spoke([x, y], 0.031, (k / 6) * TAU + 0.52));
        }),
        lighter(color, r % 2 === 0 ? 0.07 : 0.05),
      ),
    ),
  ];
}

// ----- What the extinctions took -------------------------------------------------------------------

/** A straight-shelled cephalopod, swimming, its arms to the right. */
export function straightShell(color = "#d8a468"): Element[] {
  const body = "#b86f62";
  const w = (x: number): number => lerp(0.012, 0.115, (x + 0.55) / 0.72);
  return [
    ...squidHead(body, [0.17, 0], 0.1),
    facets(
      [
        [
          [-0.55, 0],
          [0.18, w(0.17)],
          [0.2, 0],
          [0.18, -w(0.17)],
        ],
      ],
      color,
    ),
    facets(
      range(6, (i): Vec[] => {
        const x = -0.4 + 0.1 * i;
        return [
          [x, w(x) * 0.98],
          [x + 0.045, w(x + 0.045) * 0.98],
          [x + 0.055, 0],
          [x + 0.045, -w(x + 0.045) * 0.98],
          [x, -w(x) * 0.98],
          [x + 0.012, 0],
        ];
      }),
      darker(color, 0.13),
    ),
    strokes(
      [
        [
          [-0.45, 0.004],
          [0.16, 0.05],
        ],
      ],
      lighter(color, 0.08),
      0.018,
    ),
  ];
}

/** A cephalopod's head and arms, out of a shell's mouth at `p`. */
function squidHead(color: string, p: Vec, r: number, turn = 0): Element[] {
  const put = ([x, y]: Vec): Vec => {
    const [c, s] = [libm.cos(turn), libm.sin(turn)];
    return [p[0] + r * (x * c - y * s), p[1] + r * (x * s + y * c)];
  };
  const arms = range(7, (i): Vec[] => {
    const s = (i - 3) / 3;
    return through(
      [
        put([0.9, 0.5 * s]),
        put([1.8, 0.62 * s + 0.1 * libm.sin(3 * i)]),
        put([2.8 - 0.4 * s * s, 1.0 * s - 0.15]),
      ],
      6,
    );
  });
  return [
    soft(
      arms.map((a) => ribbon(a, (u) => r * lerp(0.17, 0.05, u))),
      darker(color, 0.05),
    ),
    soft(
      [
        [
          [-0.3, 0.85],
          [0.6, 0.85],
          [1.25, 0.5],
          [1.3, -0.5],
          [0.6, -0.85],
          [-0.3, -0.85],
        ].map((q) => put(q as unknown as Vec)),
      ],
      color,
    ),
    ...eye(put([0.72, 0.28]), 0.24 * r),
  ];
}

/** An ammonite: a ribbed shell coiled in a plane, its arms to the right. */
export function ammonite(color = "#cf9a5e"): Element[] {
  const { els, mouth } = coil([-0.08, 0], 0.43, 0.135, 2.6, 0.45, color, 0.2);
  return [...squidHead("#a9665e", mouth, 0.12, -0.35), ...els];
}

/** Dunkleosteus, an armored fish with jaws of bone, facing right. */
export function armoredFish(color = "#7b8c99"): Element[] {
  const body: Vec[] = [
    [0.12, 0.2],
    [-0.1, 0.17],
    [-0.32, 0.07],
    [-0.45, 0.03],
    [-0.45, -0.02],
    [-0.3, -0.07],
    [-0.08, -0.17],
    [0.12, -0.2],
  ];
  const tail: Vec[] = [
    [-0.4, 0.04],
    [-0.54, 0.21],
    [-0.52, 0.03],
    [-0.55, -0.15],
    [-0.4, -0.03],
  ];
  const plate = mix(color, "#cbb58d", 0.45);
  return [
    facets([tail], darker(color, 0.08)),
    soft(
      [
        [
          [-0.02, 0.17],
          [-0.13, 0.29],
          [-0.24, 0.24],
          [-0.24, 0.1],
        ],
        [
          [0.06, -0.17],
          [-0.02, -0.31],
          [-0.12, -0.27],
          [-0.08, -0.15],
        ],
      ],
      darker(color, 0.1),
    ),
    soft([body], color),
    soft(
      [
        [
          [0.1, -0.05],
          [-0.1, -0.06],
          [-0.3, -0.03],
          [-0.3, -0.065],
          [-0.08, -0.165],
          [0.12, -0.19],
        ],
      ],
      lighter(color, 0.1),
    ),
    // The head and trunk shields, plate by plate.
    soft(
      [
        [
          [0.08, 0.205],
          [0.26, 0.215],
          [0.4, 0.14],
          [0.45, 0.04],
          [0.42, -0.02],
          [0.25, -0.03],
          [0.07, -0.02],
        ],
      ],
      plate,
    ),
    soft(
      [
        [
          [0.09, 0.2],
          [-0.03, 0.18],
          [-0.07, 0.02],
          [0.0, -0.18],
          [0.1, -0.19],
          [0.08, 0],
        ],
      ],
      darker(plate, 0.06),
    ),
    // The lower jaw and the blades of bone it shears with.
    soft(
      [
        [
          [0.1, -0.06],
          [0.26, -0.09],
          [0.4, -0.095],
          [0.42, -0.135],
          [0.28, -0.2],
          [0.1, -0.2],
        ],
      ],
      darker(plate, 0.03),
    ),
    facets(
      [
        [
          [0.43, -0.005],
          [0.4, -0.09],
          [0.37, -0.02],
        ],
        [
          [0.37, -0.02],
          [0.33, -0.05],
          [0.28, -0.028],
        ],
        [
          [0.42, -0.12],
          [0.385, -0.035],
          [0.35, -0.095],
        ],
      ],
      "#efe6d2",
    ),
    strokes(
      [
        [
          [0.26, 0.21],
          [0.24, 0.1],
          [0.12, 0.05],
        ],
        [
          [0.24, 0.1],
          [0.33, 0.02],
        ],
        [
          [0.06, 0.19],
          [0.05, 0.05],
          [0.09, -0.06],
        ],
      ],
      darker(plate, 0.16),
      0.012,
    ),
    dots([[0.335, 0.095, 0.042]], darker(plate, 0.14)),
    ...eye([0.335, 0.095], 0.026),
  ];
}

/** A horn coral, 1 tall: a ridged cup with its tentacles out. */
export function hornCoral(color = "#cf8f77"): Element[] {
  const line = through(
    [
      [-0.12, 0.0],
      [0.02, 0.2],
      [0.02, 0.45],
      [-0.06, 0.72],
    ],
    7,
  );
  const half = (u: number): number => lerp(0.045, 0.24, libm.pow(u, 0.8));
  const top = line.at(-1)!;
  return [
    strokes(
      range(11, (i): Vec[] => {
        const s = (i - 5) / 5;
        return through(
          [
            [top[0] + 0.17 * s, top[1]],
            [top[0] + 0.25 * s, top[1] + 0.16],
            [top[0] + 0.33 * s, top[1] + 0.26 - 0.1 * s * s],
          ],
          5,
        );
      }),
      "#a9c48a",
      0.04,
    ),
    facets([sleeve(line, half)], color),
    strokes(
      [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((s) =>
        range(9, (i): Vec =>
          beside(line, 0.08 + 0.11 * i, s * half(0.08 + 0.11 * i)),
        ),
      ),
      darker(color, 0.1),
      0.014,
    ),
    strokes(
      range(5, (i): Vec[] => {
        const u = 0.3 + 0.15 * i;
        const c = at(line, u);
        return [
          beside(line, u, half(u) * 0.97),
          [c[0], c[1] - 0.035],
          beside(line, u, -half(u) * 0.97),
        ];
      }),
      darker(color, 0.17),
      0.016,
    ),
    soft([oval(top, 0.245, 0.075, 20, 0.2)], lighter(color, 0.09)),
    soft([oval(top, 0.15, 0.04, 16, 0.2)], darker(color, 0.13)),
  ];
}

/** A sea lily, 1 tall: a jointed stalk, a cup and feathered arms. */
export function seaLily(color = "#c98b52"): Element[] {
  const stalk = through(
    [
      [0, 0],
      [-0.03, 0.25],
      [0.01, 0.55],
    ],
    8,
  );
  const arms = range(7, (i) => {
    const s = (i - 3) / 3;
    return through(
      [
        [0.01 + 0.06 * s, 0.63],
        [0.01 + 0.2 * s, 0.8],
        [0.01 + 0.3 * s, 1 - 0.13 * s * s],
      ],
      7,
    );
  });
  return [
    strokes(
      arms.flatMap((a) =>
        range(11, (j) =>
          [1, -1].map((s): Vec[] => {
            const u = 0.16 + 0.076 * j;
            return [at(a, u), add(beside(a, u, s * 0.045), [0, 0.035])];
          }),
        ).flat(),
      ),
      lighter(color, 0.05),
      0.011,
    ),
    strokes(arms, color, 0.026),
    strokes([stalk], color, 0.045),
    strokes(
      range(15, (i): Vec[] => {
        const u = 0.05 + 0.063 * i;
        return [beside(stalk, u, 0.021), beside(stalk, u, -0.021)];
      }),
      darker(color, 0.15),
      0.012,
    ),
    soft(
      [
        [
          [-0.03, 0.54],
          [-0.08, 0.62],
          [-0.06, 0.68],
          [0.08, 0.68],
          [0.1, 0.62],
          [0.05, 0.54],
        ],
      ],
      darker(color, 0.05),
    ),
  ];
}

/** An ichthyosaur, a reptile shaped like a dolphin, facing right. */
export function ichthyosaur(color = "#5f7f94"): Element[] {
  const back: Vec[] = [
    [0.56, -0.02],
    [0.42, 0.012],
    [0.33, 0.06],
    [0.16, 0.13],
    [-0.08, 0.125],
    [-0.3, 0.055],
    [-0.45, 0.01],
  ];
  const belly: Vec[] = [
    [-0.45, -0.02],
    [-0.28, -0.03],
    [-0.06, -0.09],
    [0.16, -0.095],
    [0.32, -0.05],
    [0.42, -0.035],
    [0.56, -0.035],
  ];
  return [
    soft(
      [
        [
          [-0.4, 0.005],
          [-0.49, 0.1],
          [-0.55, 0.17],
          [-0.52, 0.03],
          [-0.52, -0.06],
          [-0.55, -0.2],
          [-0.47, -0.12],
        ],
        [
          [0.06, 0.12],
          [-0.03, 0.24],
          [-0.1, 0.25],
          [-0.1, 0.12],
        ],
      ],
      darker(color, 0.08),
    ),
    soft([[...back, ...belly]], color),
    soft(
      [[...belly.slice(1, -1), [0.3, -0.02], [0.05, -0.035], [-0.2, -0.005]]],
      mix(color, "#efe6d6", 0.6),
    ),
    soft(
      [
        [
          [0.2, -0.05],
          [0.12, -0.17],
          [0.04, -0.22],
          [0.06, -0.13],
          [0.1, -0.05],
        ],
        [
          [-0.2, -0.04],
          [-0.27, -0.11],
          [-0.31, -0.11],
          [-0.27, -0.03],
        ],
      ],
      darker(color, 0.05),
    ),
    strokes(
      [
        [
          [0.55, -0.028],
          [0.42, -0.012],
          [0.31, -0.005],
        ],
      ],
      darker(color, 0.2),
      0.01,
    ),
    dots([[0.3, 0.035, 0.034]], lighter(color, 0.12)),
    ...eye([0.3, 0.035], 0.024),
  ];
}

/** A bony fish of today's seas, facing right. */
export function bonyFish(color = "#d98d4e"): Element[] {
  return [
    facets(
      [
        [
          [-0.34, 0.02],
          [-0.52, 0.17],
          [-0.46, 0],
          [-0.52, -0.17],
          [-0.34, -0.02],
        ],
      ],
      darker(color, 0.05),
    ),
    soft(
      [
        [
          [0.2, 0.15],
          [0.06, 0.27],
          [-0.14, 0.2],
          [-0.22, 0.08],
        ],
        [
          [0.02, -0.14],
          [-0.1, -0.24],
          [-0.2, -0.16],
          [-0.18, -0.08],
        ],
      ],
      darker(color, 0.06),
    ),
    soft(
      [
        [
          [0.5, 0.0],
          [0.36, 0.11],
          [0.12, 0.175],
          [-0.14, 0.11],
          [-0.37, 0.03],
          [-0.37, -0.03],
          [-0.14, -0.12],
          [0.12, -0.165],
          [0.36, -0.1],
        ],
      ],
      color,
    ),
    soft(
      [
        [
          [0.44, -0.045],
          [0.1, -0.05],
          [-0.3, -0.02],
          [-0.14, -0.105],
          [0.12, -0.15],
          [0.34, -0.095],
        ],
      ],
      lighter(color, 0.11),
    ),
    strokes(
      [
        [
          [0.27, 0.12],
          [0.2, 0.01],
          [0.26, -0.11],
        ],
      ],
      darker(color, 0.15),
      0.016,
    ),
    soft(
      [
        [
          [0.17, -0.01],
          [0.02, 0.03],
          [-0.02, -0.05],
          [0.1, -0.075],
        ],
      ],
      darker(color, 0.08),
    ),
    ...eye([0.36, 0.035], 0.03),
  ];
}

/** An animal set in its place: its middle or its foot at `p`, `size` long. */
export const stand = (
  key: string,
  els: readonly Element[],
  p: Vec,
  size: number,
  o: {
    readonly turn?: number;
    readonly left?: boolean;
    readonly opacity?: number;
  } = {},
): Element =>
  group(
    {
      key,
      at: p,
      scale: o.left === true ? [-size, size] : size,
      ...(o.turn === undefined ? {} : { rotate: o.turn }),
      ...(o.opacity === undefined || o.opacity > 0.99
        ? {}
        : { opacity: o.opacity }),
    },
    els,
  );
