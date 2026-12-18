/**
 * The single cells that go about (cell.ts): a ciliate, slipper shaped,
 * rowed by the beat of its cilia, and an amoeboid cell, flowing into the
 * pseudopods it puts out. Each is drawn cut across, as the other cells
 * are, its contents in the places a source gives them.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, seeded } from "./plant-geom.ts";
import {
  TAU,
  around,
  boxOf,
  darker,
  dist,
  dots,
  facets,
  inset,
  inside,
  lighter,
  mid,
  normals,
  put,
  ramp,
  ribbon,
  rings,
  roundOutline,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { hueOf, part, under, unnamed } from "./cell-draw.ts";
import {
  aside,
  cupOf,
  cupped,
  emptying,
  mealOf,
  mealReach,
  prey,
  vacuole,
} from "./cell-engulf.ts";
import type { Meal } from "./cell-engulf.ts";
import { Room } from "./cell-layout.ts";
import {
  contractile,
  foodVacuoles,
  golgi,
  lysosomes,
  mitochondria,
} from "./cell-organelles.ts";
import type { Place } from "./cell-organelles.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** A count's share of its cycle, from 0 up to 1. */
const phase = (x: number): number => x - Math.floor(x);

/** How full a contractile vacuole is, `t` through its cycle: filling slowly, then emptied at once. */
export function filling(t: number): number {
  const u = phase(t);
  return u < 0.82 ? smoothstep(u / 0.82) : 1 - smoothstep((u - 0.82) / 0.18);
}

// ----- A ciliate -----------------------------------------------------------------------------

/** Half the slipper's width at each place along it, over its greatest. */
const SLIPPER: readonly Vec[] = [
  [-1, 0],
  [-0.985, 0.17],
  [-0.94, 0.33],
  [-0.84, 0.53],
  [-0.66, 0.76],
  [-0.42, 0.93],
  [-0.16, 1],
  [0.14, 0.97],
  [0.42, 0.87],
  [0.66, 0.74],
  [0.83, 0.58],
  [0.93, 0.4],
  [0.98, 0.21],
  [1, 0],
];

/** The groove's depth at x, over the greatest half width: from the front to the middle. */
const groove = (x: number): number => {
  const u = clamp((x - 0.02) / 0.94);
  return u <= 0 || u >= 1
    ? 0
    : 0.34 * libm.pow(libm.sin(Math.PI * libm.pow(u, 0.62)), 1.3);
};

/** A slipper-shaped body, its front to the right and its groove below. */
function slipper(w: number): Vec[] {
  const bottom = SLIPPER.map(([x, h]): Vec => [
    x,
    -w * Math.max(0, h - groove(x)),
  ]);
  const top = SLIPPER.slice(1, -1).map(([x, h]): Vec => [x, w * h]);
  const pts = [...bottom, ...top.reverse()];
  // Sampled closely and smoothly round.
  const n = pts.length;
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    for (let j = 0; j < 6; j++) {
      const t = j / 6;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return around(out, 140);
}

/** The path food vacuoles are carried round, from the gullet to the anal pore. */
const ROUND: readonly Vec[] = [
  [-0.2, -0.36],
  [-0.48, -0.56],
  [-0.74, -0.36],
  [-0.83, 0.06],
  [-0.66, 0.5],
  [-0.3, 0.64],
  [0.14, 0.64],
  [0.5, 0.56],
  [0.76, 0.3],
  [0.8, -0.08],
  [0.6, -0.28],
  [0.28, -0.12],
  [-0.1, 0],
  [-0.36, -0.12],
  [-0.39, -0.5],
  [-0.36, -0.8],
];

export function ciliate(b: CellBuild): Drawing {
  const c = b.colors;
  const w = b.width;
  const loop = slipper(w);
  const ns = normals(loop);
  const cilium = b.sizes.cilia * 2;
  const waves = 9;
  const beat = (n: number, long: number, from: Vec[], out: Vec[]): Vec[][] =>
    Array.from({ length: n }, (_, i) => {
      const j = Math.floor(((i + 0.5) / n) * from.length) % from.length;
      const p = from[j]!;
      const q = out[j]!;
      const u = i / n;
      // A wave runs along the rows: each beats a little after the next.
      const t = phase(u * waves - b.swim * 3);
      // Back with a stiff stroke, forward bent low.
      const stroke =
        t < 0.35 ? smoothstep(t / 0.35) : 1 - smoothstep((t - 0.35) / 0.65);
      const backward = -1;
      const a0 = libm.atan2(q[1], q[0]);
      const side = q[1] >= 0 ? 1 : -1;
      const lean = lerp(-0.45, 1.0, stroke) * side * -backward;
      const bend = (t < 0.35 ? 0.1 : -0.75) * side * -backward;
      const a = a0 + lean * 0.62 * Math.min(1, Math.abs(q[1]) * 1.6 + 0.15);
      const m = spoke(p, long * 0.55, a);
      return [p, m, spoke(m, long * 0.5, a + bend)];
    });
  const cilia = beat(b.has.cilia, cilium, loop, ns);
  // The groove's hollow, its wall seen beyond the cut, and the gullet.
  const hollow: Vec[] = [];
  for (let i = 0; i <= 14; i++) {
    const x = lerp(0.0, 0.95, i / 14);
    const at = heightBelow(loop, x);
    hollow.push([x, at]);
  }
  const lipLine = hollow.map(([x, y], i): Vec => {
    const u = i / 14;
    return [x, y - w * 0.3 * libm.sin(Math.PI * libm.pow(u, 0.7)) - 0.004];
  });
  const mouth: Vec = [0.0, heightBelow(loop, 0.0)];
  const gullet = smoothly([
    [0.1, heightBelow(loop, 0.1) - 0.026],
    [0.0, -w * 0.64],
    [-0.1, -w * 0.5],
    [-0.17, -w * 0.43],
  ]);
  // Open at the mouth, where its wall runs into the groove's.
  const funnel = (less: number): Vec[] =>
    ribbon(gullet, (u) => lerp(0.062, 0.021, smoothstep(u)) - less).slice(
      0,
      -3,
    );
  const sulcus = part("oralGroove", [
    soft(
      [[...hollow, ...lipLine.slice(1, -1).reverse()]],
      darker(c.membrane, 0.02),
    ),
    soft(
      [
        [
          ...hollow.map(([x, y]): Vec => [x, y - 0.006]),
          ...lipLine
            .slice(1, -1)
            .map(([x, y], i): Vec => [x, lerp(y, hollow[i + 1]![1], 0.22)])
            .reverse(),
        ],
      ],
      mix(c.membrane, "#ffffff", 0.42),
    ),
    strokes(
      hollow.slice(2, -1).map(([x, y], i): Vec[] => [
        [x, y - 0.004],
        [x - 0.02 + 0.016 * libm.sin(i - b.swim * 3 * TAU), y - 0.045],
        [x - 0.05 + 0.02 * libm.sin(i - b.swim * 3 * TAU), y - 0.075],
      ]),
      c.membrane,
      0.0075,
    ),
  ]);
  const throat = part("gullet", [
    facets([funnel(0)], c.membrane),
    facets([funnel(0.011)], mix(c.membrane, "#ffffff", 0.42)),
  ]);
  const n = b.has.trichocysts;
  const darts = around(inset(loop, 0.058), Math.max(1, n));
  const dn = normals(darts);
  const skin: Element[] = [
    ...part("membrane", [
      soft([under(loop, 0.12)], darker(c.membrane, 0.1), { key: "outside" }),
      soft([loop], c.membrane),
      rings([inset(loop, 0.011)], mix(c.membrane, "#ffffff", 0.55), 0.007, {
        key: "alveoli",
      }),
    ]),
    ...part("cytoplasm", [
      soft([inset(loop, 0.021)], lighter(c.cytoplasm, 0.035), {
        key: "ectoplasm",
      }),
      soft([inset(loop, 0.098)], c.cytoplasm, { key: "endoplasm" }),
    ]),
  ];
  // Food goes round as it is digested, one place on for each count.
  const path = ROUND.map(([x, y]): Vec => [x, y * w]);
  const meals = b.has.foodVacuoles;
  const food = Array.from({ length: meals }, (_, i) => {
    const age = (i + phase(b.feed)) / meals;
    const at = stretch(smoothly(path), 0, Math.max(0.001, age)).at(-1)!;
    const size =
      b.sizes.foodVacuoles *
      2 *
      lerp(1, 0.62, age) *
      clamp(age * 14 + 0.12) *
      clamp((1 - age) * 14);
    return { at, turn: 0, size, seed: 5, age };
  }).filter((p) => p.size > 0.012);
  const proct: Vec = [-0.36, heightBelow(loop, -0.36)];
  // Two contractile vacuoles near the back, taking turns.
  const cv = b.sizes.contractileVacuoles * 2;
  const vacuoles = (
    [
      [0.47, 0.22, 0.55],
      [-0.57, 0.06, 0.05],
    ] as const
  )
    .slice(0, b.has.contractileVacuoles)
    .map(([x, y, t], i) => ({
      at: [x, y * w] as Vec,
      turn: 0.3 + i * 0.5,
      size: cv,
      seed: i + 2,
      full: filling(b.pump + t),
    }));
  const N: Vec = [-0.06, 0.02 * w];
  const nr = b.sizes.nucleus;
  const spine = Array.from({ length: 9 }, (_, i): Vec => {
    const u = i / 4 - 1;
    return put([u * nr * 0.75, 0.16 * u * u * nr], N, 0.12);
  });
  const bean = (less: number): Vec[] =>
    ribbon(spine, (u) => nr * (0.46 - 0.05 * libm.sin(Math.PI * u)) - less);
  const nHue = hueOf(c, "nucleus");
  const small = Array.from(
    { length: b.has.micronuclei },
    (_, i): [number, number, number] => {
      const q = put([lerp(0, 0.5, i * 0.6) * nr, 0.5 * nr], N, 0.12);
      return [q[0], q[1], nr * 0.14];
    },
  );
  const rnd = seeded(b.seed);
  const grains: [number, number, number][] = [];
  const inner = inset(loop, 0.11);
  for (let i = 0; i < 170; i++) {
    const p: Vec = [rnd() * 2 - 1, (rnd() * 2 - 1) * w];
    if (inside(inner, p)) {
      grains.push([p[0], p[1], 0.0042 + 0.004 * rnd()]);
    }
  }
  return {
    els: [
      ...part(
        "cilia",
        b.has.cilia === 0 ? [] : [strokes(cilia, c.surface, 0.0095)],
      ),
      ...sulcus,
      ...skin,
      ...(n === 0
        ? []
        : part("trichocysts", [
            soft(
              darts.map((p, i) => {
                const q = dn[i]!;
                return ribbon(
                  [
                    [p[0] - q[0] * 0.021, p[1] - q[1] * 0.021],
                    p,
                    [p[0] + q[0] * 0.023, p[1] + q[1] * 0.023],
                  ],
                  (u) => 0.0065 * (1 - 0.7 * Math.abs(2 * u - 1)),
                );
              }),
              mix(c.membrane, "#3a4a66", 0.45),
            ),
          ])),
      dots(grains, darker(c.cytoplasm, 0.1), { key: "grains" }),
      ...throat,
      ...(food.length === 0
        ? []
        : part("foodVacuoles", foodVacuoles(food, hueOf(c, "foodVacuoles")))),
      ...(b.has.nucleus === 0
        ? []
        : part("macronucleus", [
            soft([bean(0)], nHue.line),
            soft([bean(0.013)], mix(c.nucleus, "#ffffff", 0.56)),
            dots(
              Array.from({ length: 46 }, (_, i) => {
                const u = (hashed(i, 1) * 2 - 1) * nr * 1.04;
                const v = (hashed(i, 2) * 2 - 1) * nr * 0.39;
                const q = put([u, v], N, 0.16);
                return [q[0], q[1], 0.009 + 0.008 * hashed(i, 3)] as const;
              }).filter(([x, y]) => inside(bean(0.034), [x, y])),
              c.chromatin,
            ),
          ])),
      ...(small.length === 0
        ? []
        : part("micronucleus", [
            dots(small, c.nucleolus),
            dots(
              small.map(([x, y, r]) => [x, y, r * 0.6]),
              mix(c.nucleolus, "#ffffff", 0.35),
            ),
          ])),
      ...(vacuoles.length === 0
        ? []
        : part(
            "contractileVacuoles",
            contractile(
              vacuoles,
              b.has.canals,
              hueOf(c, "contractileVacuoles"),
            ),
          )),
      ...part("cytoproct", [
        strokes(
          [
            [
              [proct[0], proct[1] + 0.075],
              [proct[0] - 0.004, proct[1] + 0.035],
              [proct[0], proct[1] - 0.008],
            ],
          ],
          c.foodVacuoles,
          0.021,
        ),
      ]),
    ],
    anchors: {
      mouth,
      front: [1, 0],
      back: [-1, 0],
      ...(b.has.nucleus === 0 ? {} : { macronucleus: N }),
    },
    reach: [...under(loop, 0.12), ...inset(loop, -cilium)],
  };
}

/** A line through few points, as many smooth ones: each span in five. */
export const smoothly = (pts: readonly Vec[]): Vec[] => {
  const out: Vec[] = [];
  const at = (i: number): Vec => pts[clamp(i, 0, pts.length - 1)]!;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b2, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < 5; j++) {
      const t = j / 5;
      const f = (k: 0 | 1): number =>
        0.5 *
        (2 * b2[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b2[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b2[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts.at(-1)!);
  return out;
};

/** The outline's lower edge at x. */
function heightBelow(loop: readonly Vec[], x: number): number {
  let best = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i]!;
    const q = loop[(i + 1) % loop.length]!;
    if (p[0] <= x !== q[0] <= x) {
      const y = lerp(p[1], q[1], (x - p[0]) / (q[0] - p[0]));
      best = Math.min(best, y);
    }
  }
  return best;
}

// ----- An amoeboid cell --------------------------------------------------------------------------

/** One pseudopod: the way it points, how far its tip reaches, and its half width. */
interface Pod {
  readonly a: number;
  readonly r: number;
  readonly w: number;
}

/**
 * The pseudopods at a moment of the crawl: each is put out near the
 * front, is passed as the cell flows on, and is drawn in at the rear, so
 * a count on, each has taken the next one's place.
 */
function pods(n: number, crawl: number, broad = 0): Pod[] {
  const out: Pod[] = [];
  const t = phase(crawl);
  const up = Math.ceil(n / 2);
  for (const [side, m, off] of [
    [1, up, 0.5],
    [-1, n - up, 0.02],
  ] as const) {
    for (let i = 0; i < m; i++) {
      const age = (i + phase(t + off)) / m;
      const a = side * lerp(0.16, 2.5, age);
      const out1 = smoothstep(clamp(age / 0.34));
      const back = smoothstep(clamp((1 - age) / 0.42));
      const ahead = lerp(1.04, lerp(0.6, 0.8, broad), age);
      out.push({
        a,
        r: lerp(0.4, ahead, out1 * back),
        w: lerp(lerp(0.15, 0.1, age), 0.26, broad),
      });
    }
  }
  return out;
}

/**
 * How far an amoeboid cell is from a long amoeba, all pseudopods, 0, to
 * one that is nearly round, 1, as a white blood cell is.
 */
const broadness = (b: CellBuild): number => clamp((b.width - 0.5) / 0.4);

/** How far the body's mass reaches along `a`, without its pseudopods. */
function massOf(b: CellBuild, a: number): number {
  const c = libm.cos(a);
  const s = libm.sin(a);
  const broad = broadness(b);
  const long = lerp(0.68, 0.88, broad);
  const deep = b.width * b.width * lerp(0.55, 0.96, broad);
  // A little longer ahead; its rear drawn together in a small tail.
  const rear =
    lerp(0.1, 0.07, broad) *
    libm.exp(-((Math.PI - Math.abs(a)) * (Math.PI - Math.abs(a))) / 0.05);
  return (
    1 / Math.sqrt((c * c) / (long * long) + (s * s) / deep) +
    rear +
    0.012 * libm.sin(9 * a)
  );
}

/** The body's outline: its mass and its pseudopods run together. */
function flowing(b: CellBuild): Vec[] {
  const all = pods(b.has.pseudopods, b.crawl, broadness(b));
  const n = 260;
  const core = (a: number): number => massOf(b, a);
  return Array.from({ length: n }, (_, i): Vec => {
    const a = (i / n) * TAU - Math.PI;
    let sum = 0;
    const p = 9;
    const add = (r: number): void => {
      sum += libm.pow(Math.max(0.01, r), p);
    };
    add(core(a));
    for (const pod of all) {
      let da = a - pod.a;
      da -= Math.round(da / TAU) * TAU;
      if (Math.abs(da) > 1.5) {
        continue;
      }
      const tip = pod.r - pod.w;
      const s = Math.abs(libm.sin(da));
      // The ray's way out of a round-tipped finger from the middle.
      // It widens toward its root.
      const cos = libm.cos(da);
      const side =
        (1.7 * pod.w) / (s + (0.7 * pod.w * cos) / Math.max(tip, 0.05));
      const along = side * cos;
      add(
        along < tip
          ? side
          : tip * libm.cos(da) +
              Math.sqrt(
                Math.max(
                  0,
                  pod.w * pod.w - tip * tip * libm.sin(da) * libm.sin(da),
                ),
              ),
      );
    }
    const r = libm.pow(sum, 1 / p);
    // Fingers bend a little, each its own way.
    const bend = 0.16 * (r - 0.5) * libm.sin(3 * a + 1);
    return [r * libm.cos(a + bend), r * libm.sin(a + bend) * 0.94];
  });
}

/** A loop eased where its pseudopods run into its body, `times` over. */
function eased(loop: readonly Vec[], times: number): Vec[] {
  let out = [...loop];
  const n = out.length;
  for (let k = 0; k < times; k++) {
    const was = out;
    out = was.map((p, i): Vec => {
      const a = was[(i + n - 1) % n]!;
      const c = was[(i + 1) % n]!;
      return [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4];
    });
  }
  return out;
}

/** Where its prey is taken in, and where its vacuole is carried to. */
function mealIn(b: CellBuild, loop: readonly Vec[]): Meal | undefined {
  const broad = broadness(b);
  const from = lerp(-0.2, 0.72, broad);
  const edge = (a: number): number => {
    let best = 0;
    let off = Infinity;
    for (const p of loop) {
      const d = Math.abs(libm.atan2(p[1], p[0]) - a);
      if (d < off) {
        off = d;
        best = Math.hypot(p[0], p[1]);
      }
    }
    return best;
  };
  return mealOf(b, edge, from, [
    lerp(0.52, 0.46, broad),
    lerp(-0.06, 0.3, broad) * (b.width / lerp(0.5, 0.9, broad)),
  ]);
}

/** Where a white blood cell's organelles lie, kept while it moves. */
interface Held {
  readonly golgi: Place[];
  readonly mitochondria: Place[];
  readonly azurophil: Place[];
  readonly specific: Place[];
}
const HELD_IN = new Map<string, Held>();

/**
 * The lobes of a nucleus in pieces, strung along an arc open toward the
 * front, and the strands of chromatin between them.
 */
function lobesOf(b: CellBuild): { at: Vec; r: number }[] {
  const n = b.has.nuclearLobes;
  const r = b.sizes.nucleus;
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI + (i - (n - 1) / 2) * lerp(1.5, 1.05, clamp((n - 2) / 3));
    const way = r * (n === 1 ? 0 : 1.02);
    return {
      at: [
        -0.06 + way * libm.cos(a) + 0.03 * hashed(i, 7),
        0.02 + way * libm.sin(a) * 1.05,
      ] as Vec,
      r:
        r * lerp(0.62, 0.48, clamp((n - 2) / 3)) * (0.92 + 0.18 * hashed(i, 8)),
    };
  });
}

function heldIn(b: CellBuild): Held {
  const { has, sizes, width, seed } = b;
  const key = JSON.stringify([has, sizes, width, seed]);
  const hit = HELD_IN.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const mass = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * TAU - Math.PI;
    return spoke([0, 0], massOf(b, a) - 0.1, a);
  });
  const room = new Room(mass, seed + 5);
  for (const l of lobesOf(b)) {
    room.bar(l.at, l.r + 0.025);
  }
  // The Golgi apparatus in the arc's hollow.
  const stack: Place[] =
    has.golgi > 0
      ? [
          {
            at: [0.04, 0.02],
            turn: Math.PI / 2,
            size: sizes.golgi * 1.5,
            seed: 4,
          },
        ]
      : [];
  for (const g of stack) {
    room.bar(g.at, g.size * 0.6);
  }
  const held: Held = {
    golgi: stack,
    mitochondria: room.place(has.mitochondria, sizes.mitochondria * 1.2, 0.46),
    azurophil: room.place(has.azurophilGranules, sizes.granules * 2.5, 1),
    specific: room.place(has.specificGranules, sizes.granules * 1.7, 1),
  };
  if (HELD_IN.size > 24) {
    HELD_IN.clear();
  }
  HELD_IN.set(key, held);
  return held;
}

/** A nucleus in lobes, its chromatin dense along their edges. */
function lobed(b: CellBuild): Element[] {
  const c = b.colors;
  const all = lobesOf(b);
  const hue = hueOf(c, "nucleus");
  const bodies = (d: number): Vec[][] =>
    all.map((l, i) =>
      roundOutline(l.r - d, (l.r - d) * 0.9, 1.4, 24).map((p) =>
        put(p, l.at, i * 1.9),
      ),
    );
  // Each strand runs into the lobes at its ends.
  const strands = (d: number): Vec[][] =>
    all.slice(1).map((l, i) => {
      const o = all[i]!;
      const bow = spoke(mid(o.at, l.at), 0.06, Math.PI);
      return ribbon(
        Array.from({ length: 9 }, (_, k) => {
          const u = k / 8;
          return mid(mid(o.at, bow, u), mid(bow, l.at, u), u);
        }),
        () => Math.max(0.006, 0.034 - d),
      );
    });
  const fill = mix(c.nucleus, "#ffffff", 0.5);
  return part("nucleus", [
    ...part("nuclearEnvelope", [
      soft(strands(0), hue.line),
      soft(bodies(0), hue.line),
    ]),
    ...part("nuclearLobes", [
      soft(strands(0.018), fill),
      soft(bodies(0.018), fill),
    ]),
    dots(
      all.flatMap((l, i) =>
        Array.from({ length: 13 }, (_, k) => {
          const a = k * 2.4 + i;
          const p = spoke(
            l.at,
            (l.r - 0.05) * Math.sqrt(0.2 + 0.8 * hashed(k, i + 3)),
            a,
          );
          return [p[0], p[1], l.r * (0.1 + 0.1 * hashed(k, i + 9))] as const;
        }),
      ),
      c.chromatin,
      { key: "chromatin" },
    ),
  ]);
}

/** The granules of a kind, those nearest its vacuole emptied into it. */
function granulesOf(
  places: readonly Place[],
  m: Meal | undefined,
  spent: number,
  color: string,
): Element[] {
  const { go, gone } = emptying(m);
  const near =
    m === undefined
      ? []
      : places
          .map((p, i) => [dist(p.at, m.at), i] as const)
          .toSorted((p, q) => p[0] - q[0])
          .slice(0, spent)
          .map(([, i]) => i);
  const at = places.map((p, i): readonly [number, number, number] => {
    const r = p.size / 2;
    const out = aside(m, p.at, r);
    if (m === undefined || !near.includes(i) || go === 0) {
      return [out[0], out[1], r];
    }
    const way = libm.atan2(out[1] - m.at[1], out[0] - m.at[0]);
    const to = mid(out, spoke(m.at, m.r + r * 0.4, way), m.e < 4.2 ? go : 0);
    return [to[0], to[1], r * (1 - gone)];
  });
  const seen = at.filter((p) => p[2] > 0.002);
  return [
    dots(seen, darker(color, 0.06)),
    dots(
      seen.map(([x, y, r]) => [x, y, r * 0.62]),
      mix(color, "#ffffff", 0.3),
    ),
  ];
}

export function amoeboid(b: CellBuild): Drawing {
  const c = b.colors;
  const loop = eased(around(flowing(b), 220), 4);
  const meal = mealIn(b, loop);
  // Its surface, with the cup it puts out round its prey.
  const face =
    meal === undefined || meal.fold < 0.002
      ? loop
      : eased(around(cupped(loop, meal), 400), 3);
  const inner = around(inset(loop, 0.048), 200);
  // Where the clear cap stands at each advancing tip.
  const t = phase(b.crawl);
  const M = b.has.crystals;
  const specks: [number, number, number][] = [];
  const plates: Vec[][] = [];
  const deepest = inset(loop, 0.07);
  for (let i = 0; i < M * 3; i++) {
    // Carried forward down the middle and back beneath the sides, one
    // place on for each count.
    const lane = Math.floor(i / 12);
    const u = ((i % 12) + t + 0.7 * hashed(i % 12, lane + 11)) / 12;
    const reach = 0.16 + 0.07 * lane;
    const a = TAU * u;
    const side = lane % 2 === 0 ? 1 : -1;
    const p = aside(meal, [
      (0.3 + 0.055 * lane) * libm.cos(a) * 1.05 + 0.05 * hashed(lane, 1),
      side * (reach * 0.5 + reach * 0.75 * libm.sin(a)),
    ]);
    if (!inside(deepest, p)) {
      continue;
    }
    if (hashed(i, 6) < 0.34) {
      const r = 0.0105;
      const q = hashed(i, 2) * 3;
      plates.push(
        [0, 1, 2, 3].map((k) =>
          spoke(p, r * (k % 2 === 0 ? 1.25 : 0.7), q + (k / 4) * TAU),
        ),
      );
    } else {
      specks.push([p[0], p[1], 0.005 + 0.0045 * hashed(i, 3)]);
    }
  }
  // Finer grains fill the fingers.
  const rnd = seeded(b.seed + 3);
  for (let i = 0; i < 240; i++) {
    const p = aside(meal, [rnd() * 2.2 - 1.1, (rnd() * 2 - 1) * 1.0]);
    if (inside(deepest, p)) {
      specks.push([p[0], p[1], 0.0036 + 0.0032 * rnd()]);
    }
  }
  const nr = b.sizes.nucleus;
  const N: Vec = [0.1, 0.03];
  const disc = roundOutline(nr, nr * 0.82, 0.8, 40).map(([x, y]): Vec => [
    x + N[0],
    y + N[1],
  ]);
  const hue = hueOf(c, "nucleus");
  const cv = b.sizes.contractileVacuoles * 2;
  const full = filling(b.pump + 0.55);
  const vac: (Place & { full: number })[] =
    b.has.contractileVacuoles === 0
      ? []
      : [{ at: [-0.42, 0.06], turn: 0, size: cv, seed: 2, full }];
  const meals = (
    [
      [0.3, -0.17, 0.14, 0.1],
      [-0.12, -0.22, 0.13, 0.45],
      [-0.14, 0.24, 0.11, 0.7],
      [0.35, 0.16, 0.1, 0.3],
      [-0.36, -0.14, 0.08, 0.85],
      [0.18, -0.3, 0.09, 0.6],
    ] as const
  )
    .slice(0, b.has.foodVacuoles)
    .map(([x, y, s, age], i) => ({
      at: aside(meal, [x, y * (b.width / 0.5)], b.sizes.foodVacuoles + 0.02),
      turn: 0,
      size: (s / 0.15) * b.sizes.foodVacuoles * 2,
      seed: i + 1,
      age,
    }));
  const broad = broadness(b);
  const tips = pods(b.has.pseudopods, b.crawl, broad).filter(
    (p) => p.r > lerp(0.55, 0.9, broad),
  );
  const clear = tips.map((p) => {
    const bend = 0.16 * (p.r - 0.5) * libm.sin(3 * p.a + 1);
    const a = p.a + bend;
    const at: Vec = [
      (p.r - p.w * 0.72) * libm.cos(a),
      (p.r - p.w * 0.72) * libm.sin(a) * 0.94,
    ];
    return { at, a, w: p.w, r: p.r };
  });
  const [x0, , x1] = boxOf(loop);
  const skin = inset(loop, 0.016);
  const held = heldIn(b);
  const cup = meal && cupOf(meal);
  // An amoeba's lysosomes are too small to see but where they gather.
  const { go, gone } = emptying(meal);
  const gathered: Place[] =
    meal === undefined ||
    b.has.azurophilGranules > 0 ||
    meal.e < 3 ||
    meal.e > 4.2
      ? []
      : Array.from({ length: 7 }, (_, i) => ({
          at: spoke(
            meal.at,
            meal.r + lerp(0.15, 0.012, go),
            // From within the cell, so from the side it came in by.
            meal.home + lerp(-1.05, 1.05, (i + 0.4 * hashed(i, 3)) / 6.4),
          ),
          turn: 0,
          size: 0.05 * ramp(meal.e, 3, 3.2) * (1 - gone),
          seed: i + 1,
        })).filter((p) => p.size > 0.026);
  const granules: Element[] = [
    ...part(
      "specificGranules",
      held.specific.length === 0
        ? []
        : granulesOf(held.specific, meal, 9, c.specificGranules),
    ),
    ...part(
      "azurophilGranules",
      held.azurophil.length === 0
        ? []
        : granulesOf(held.azurophil, meal, 6, c.azurophilGranules),
    ),
  ];
  return {
    els: [
      ...part("membrane", [
        soft([under(face, 0.035)], darker(c.membrane, 0.1), { key: "outside" }),
        soft([face], c.membrane),
      ]),
      ...part("ectoplasm", [soft([inset(face, 0.016)], c.surface)]),
      ...(cup === undefined
        ? []
        : part("phagocyticCup", [
            soft([cup], mix(c.surface, c.membrane, 0.22)),
          ])),
      ...part("endoplasm", [
        soft([around(inner, 110)], darker(c.cytoplasm, 0.03)),
        soft([around(inset(inner, 0.035), 110)], c.cytoplasm),
        dots(specks, darker(c.cytoplasm, 0.2), { key: "granules" }),
      ]),
      ...(clear.length === 0
        ? []
        : part("pseudopods", [
            // The clear cap of ectoplasm at each tip.
            facets(
              clear.map(({ at, a, w, r }) => {
                // It deepens as the pseudopod is put out.
                const least = lerp(
                  0.65,
                  -0.75,
                  smoothstep(clamp((r - 0.55) / 0.2)),
                );
                // The outline's tip, closed by the rounded front of the
                // granules, which leaves each side along it.
                const out = (p: Vec): number =>
                  (p[0] - at[0]) * libm.cos(a) + (p[1] - at[1]) * libm.sin(a);
                const m = skin.length;
                let top = 0;
                skin.forEach((p, i) => {
                  if (dist(p, at) < w * 1.2 && out(p) > out(skin[top]!)) {
                    top = i;
                  }
                });
                const tip = [skin[top]!];
                const leave = [1, -1].map((s): readonly [Vec, Vec] => {
                  let k = 1;
                  for (; k < 30; k++) {
                    const p = skin[(top + s * k + m) % m]!;
                    if (out(p) < least * w || dist(p, at) > w * 1.8) {
                      break;
                    }
                    tip[s > 0 ? "push" : "unshift"](p);
                  }
                  const p = skin[(top + s * (k - 1) + m) % m]!;
                  const o = skin[(top + s * Math.max(0, k - 5) + m) % m]!;
                  const far = Math.max(1e-6, dist(p, o));
                  const [x, y] = [(o[0] - p[0]) / far, (o[1] - p[1]) / far];
                  // In from the side by the ectoplasm's depth.
                  const from: Vec = [
                    p[0] + s * 0.034 * y,
                    p[1] - s * 0.034 * x,
                  ];
                  return [from, [from[0] + x * w * 0.9, from[1] + y * w * 0.9]];
                });
                const [[p, pc], [q, qc]] = leave as [
                  readonly [Vec, Vec],
                  readonly [Vec, Vec],
                ];
                return [
                  ...tip,
                  ...Array.from({ length: 13 }, (_, i): Vec => {
                    const u = i / 12;
                    const [c0, c1, c2] = [
                      mid(p, pc, u),
                      mid(pc, qc, u),
                      mid(qc, q, u),
                    ];
                    return mid(mid(c0, c1, u), mid(c1, c2, u), u);
                  }),
                ];
              }),
              c.surface,
              { key: "hyalineCaps" },
            ),
          ])),
      ...(plates.length === 0
        ? []
        : part("crystals", [
            facets(plates, "#f4efd2"),
            rings(plates, darker(c.cytoplasm, 0.32), 0.003),
          ])),
      ...(meals.length === 0
        ? []
        : part("foodVacuoles", foodVacuoles(meals, hueOf(c, "foodVacuoles")))),
      ...(vac.length === 0
        ? []
        : part(
            "contractileVacuoles",
            contractile(vac, 0, hueOf(c, "contractileVacuoles")),
          )),
      ...part(
        "golgi",
        held.golgi.length === 0
          ? []
          : unnamed(golgi(held.golgi, b.has.golgi, hueOf(c, "golgi"))),
      ),
      ...part(
        "mitochondria",
        held.mitochondria.length === 0
          ? []
          : unnamed(
              mitochondria(
                held.mitochondria.map((p) => ({
                  ...p,
                  at: aside(meal, p.at, p.size * 0.6),
                })),
                hueOf(c, "mitochondria"),
                0.46,
              ),
            ),
      ),
      ...granules,
      ...(meal === undefined
        ? []
        : [
            ...part("phagosome", vacuole(b, meal)),
            ...part("prey", prey(b, meal)),
            ...part(
              "lysosomes",
              gathered.length === 0
                ? []
                : lysosomes(gathered, hueOf(c, "lysosomes")),
            ),
          ]),
      ...(b.has.nucleus === 0
        ? []
        : b.has.nuclearLobes > 0
          ? lobed(b)
          : part("nucleus", [
              soft([inset(disc, 0.02)], mix(c.nucleus, "#ffffff", 0.66)),
              dots(
                Array.from({ length: 44 }, (_, i) => {
                  const q = spoke(
                    [0, 0],
                    (nr - 0.055) * Math.sqrt(hashed(i, 1)),
                    i * 2.4,
                  );
                  return [
                    q[0] + N[0],
                    q[1] * 0.8 + N[1],
                    0.006 + 0.007 * hashed(i, 2),
                  ] as const;
                }),
                c.chromatin,
                { key: "chromatin" },
              ),
              ...part("nuclearEnvelope", [
                rings([disc], hue.line, 0.011),
                rings([inset(disc, 0.018)], hue.line, 0.008),
              ]),
            ])),
    ],
    anchors: {
      front: [x1, 0],
      back: [x0, 0],
      ...(b.has.nucleus === 0
        ? {}
        : {
            nucleus:
              b.has.nuclearLobes > 0
                ? lobesOf(b)[Math.floor((b.has.nuclearLobes - 1) / 2)]!.at
                : N,
          }),
      ...(meal === undefined ? {} : { prey: meal.at }),
    },
    reach: [
      ...under(loop, 0.035),
      ...(meal === undefined ? [] : mealReach(meal)),
    ],
  };
}
