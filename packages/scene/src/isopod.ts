/**
 * Isopod: a woodlouse that rolls into a ball, a pill bug, from above or
 * from the side (notebooks/assets.md, "A pill bug rolls into a ball").
 * Its back is a row of hard plates, the tergites: the head, one segment;
 * the pereon, seven segments, each with a pair of legs; the pleon, five
 * smaller ones; and the pleotelson at its end, small uropods either side
 * of it. Its first antennae are tiny stubs between its large second
 * ones.
 *
 * - `curl` rolls it into a ball, 0 walking to 1 rolled: its back bends
 *   from a dome to a circle, the hard plates outside, its legs folded
 *   in and its antennae drawn in. Rolling is drawn from the side.
 *
 * x is along the body, the head to the right facing right; y is across
 * it from above, and up from the side.
 */

import { mirrored } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import { darker, dots, lighter, soft, strokes } from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { turning } from "./posing.ts";
import { drawnKeys } from "./unseen.ts";

export const ISOPOD_VIEWS = ["above", "side"] as const;
export type IsopodView = (typeof ISOPOD_VIEWS)[number];

const PALETTE = {
  body: "#6c6e73",
  legs: "#8e877d",
  antennae: "#5a5c61",
  eyes: "#1c1c1e",
  spots: "#d9cfa0",
} as const;
export type IsopodColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface IsopodBuild {
  /** Faint pale spots in rows on its plates. */
  readonly spots: boolean;
  readonly curl: number;
  readonly view: IsopodView;
  readonly facing: "right" | "left";
  readonly colors: IsopodColors;
  readonly outline?: string;
  readonly squash: number;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
  readonly pts: Vec[];
}

// ----- What is judged --------------------------------------------------------------
//
// Its sources give its plates, their count and order, its legs, its
// antennae and that it rolls into a ball. Each plate's length, its
// breadth and depth, and the shape of its curve as it rolls are judged,
// and the notebook says so.

type Kind = "pleotelson" | "pleon" | "pereon" | "head";

/** Its plates from its tail to its head, each with its share of the back's length. */
export const PLATES: readonly (readonly [Kind, number])[] = [
  ["pleotelson", 0.045],
  ...Array.from({ length: 5 }, (): [Kind, number] => ["pleon", 0.032]),
  ["pereon", 0.09],
  ...Array.from({ length: 5 }, (): [Kind, number] => ["pereon", 0.1]),
  ["pereon", 0.12],
  ["head", 0.1],
];
const TOTAL = PLATES.reduce((a, [, l]) => a + l, 0);
/** Where each plate begins and ends along its back, from its tail (0) to its head (1). */
const EDGES: readonly (readonly [Kind, number, number])[] = (() => {
  let at = 0;
  return PLATES.map(([k, l]): [Kind, number, number] => {
    const from = at;
    at += l / TOTAL;
    return [k, from, at];
  });
})();
const PEREON = EDGES.filter(([k]) => k === "pereon");
const PLEON = EDGES.filter(([k]) => k === "pleon");

/** From above: its half breadth at most, its length being 1. */
const BROAD = 0.25;
/** From the side: its back's length, how far it turns walking and rolled, and how deep its ends are. */
const BACK = 1.12;
const DOME = 1.5;
const BALL = 2 * Math.PI * 0.985;
const END = 0.07;
/** Its depth as it rolls: rolled, the ball's radius. */
const DEEP = BACK / BALL;
/** How high its legs hold its belly, walking. */
const LEGS = 0.05;
/** Its plates' shapes, which an outline lines where they cross. */
const PLATE = { key: "plate" } as const;
/** How far each plate reaches over the one behind it. */
const OVER = 0.008;

const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const mixed = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const rot = ([x, y]: Vec, deg: number): Vec => {
  const a = (deg * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return [x * c - y * s, x * s + y * c];
};
const span = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// ----- From above ------------------------------------------------------------------

/** Its half breadth at `u` along it, from its tail (0) to its head (1): an oval, the head narrower. */
function breadth(u: number): number {
  const w =
    BROAD * libm.pow(Math.max(0, libm.sin(Math.PI * lerp(0.03, 0.97, u))), 0.5);
  return w * lerp(1, 0.72, smoothstep(clamp((u - 0.86) / 0.14)));
}
const xOf = (u: number): number => u - 0.5;

function plateAbove(from: number, to: number): Vec[] {
  const us = span(Math.max(0, from - OVER), to, 6);
  return [
    ...us.map((u): Vec => [xOf(u), breadth(u)]),
    ...us
      .slice()
      .reverse()
      .map((u): Vec => [xOf(u), -breadth(u)]),
  ];
}

/** A plate's back edge, bowed a little toward its tail. */
function seamAbove(u: number): Vec[] {
  return span(-1, 1, 8).map((t): Vec => [
    xOf(u) - 0.012 * (1 - t * t),
    t * breadth(u) * 0.97,
  ]);
}

function drawAbove(b: IsopodBuild): Drawing {
  const c = b.colors;
  const seam = darker(c.body, 0.2);
  const legs: Vec[][] = [];
  for (const [i, [, from, to]] of PEREON.entries()) {
    const u = (from + to) / 2;
    const dx = lerp(-0.04, 0.05, i / 6);
    for (const s of [1, -1]) {
      legs.push([
        [xOf(u), s * (breadth(u) - 0.03)],
        [xOf(u) + dx, s * (breadth(u) + 0.012)],
      ]);
    }
  }
  const head = EDGES[EDGES.length - 1]!;
  const front = xOf(1);
  const antennae = [1, -1].map((s): Vec[] => {
    const root: Vec = [xOf(0.985), s * 0.6 * breadth(0.985)];
    const a = plus(root, [0.1, s * 0.07]);
    const k = plus(a, [0.08, s * 0.08]);
    return [root, a, k, plus(k, [0.11, s * 0.035])];
  });
  const antennules = [1, -1].map((s): Vec[] => [
    [front - 0.01, s * 0.025],
    [front + 0.02, s * 0.03],
  ]);
  const eyes: [number, number, number][] = [1, -1].map((s) => [
    xOf(0.95),
    s * 0.78 * breadth(0.95),
    0.016,
  ]);
  const uropods = [1, -1].map((s): Vec[] => [
    [xOf(0.0), s * 0.045],
    [xOf(0.03), s * 0.06],
    [xOf(0.045), s * 0.04],
  ]);
  const spots: [number, number, number][] = b.spots
    ? PEREON.flatMap(([, from, to]) => {
        const u = (from + to) / 2;
        return [0.35, 0.68, -0.35, -0.68].map((k): [number, number, number] => [
          xOf(u),
          k * breadth(u),
          0.012,
        ]);
      })
    : [];
  const tergites = EDGES.filter(([k]) => k === "pereon" || k === "pleon");
  const els: Element[] = [
    ...part("legs", [strokes(legs, c.legs, 0.016)]),
    ...part("uropods", [soft(uropods, c.body)]),
    ...part("antennae", [
      strokes(antennae, c.antennae, 0.018),
      strokes(
        antennae.map((a) => a.slice(2)),
        lighter(c.antennae, 0.12),
        0.011,
      ),
    ]),
    ...part("antennules", [strokes(antennules, c.antennae, 0.014)]),
    ...part("pleotelson", [soft([plateAbove(0, EDGES[0]![2])], c.body, PLATE)]),
    ...part("tergites", [
      soft(
        tergites.map(([, from, to]) => plateAbove(from, to)),
        c.body,
        PLATE,
      ),
      strokes(
        tergites.map(([, from]) => seamAbove(from)),
        seam,
        0.006,
      ),
      ...(spots.length > 0 ? [dots(spots, c.spots, { opacity: 0.5 })] : []),
    ]),
    ...part("head", [
      soft([plateAbove(head[1], 1)], c.body, PLATE),
      strokes([seamAbove(head[1])], seam, 0.006),
    ]),
    ...part("eyes", [dots(eyes, c.eyes)]),
  ];
  const mid = (e: readonly [Kind, number, number]): number => (e[1] + e[2]) / 2;
  return {
    els,
    pts: [
      ...plateAbove(0, 1),
      ...legs.flat(),
      ...antennae.flat(),
      ...antennules.flat(),
      ...uropods.flat(),
    ],
    anchors: {
      body: [0, 0.1],
      back: [xOf(0.03), 0],
      head: [xOf(0.95), 0.08],
      tergites: [xOf(mid(PEREON[3]!)), 0.5 * BROAD],
      pereon: [xOf(mid(PEREON[3]!)), 0],
      pleon: [xOf(mid(PLEON[2]!)), 0],
      pleotelson: [xOf(0.02), 0],
      uropods: uropods[0]![1]!,
      antennae: antennae[0]![2]!,
      antennules: antennules[0]![1]!,
      eyes: [eyes[0]![0], eyes[0]![1]],
      legs: legs[6]![1]!,
    },
  };
}

// ----- From the side, and rolling --------------------------------------------------

export interface Side {
  /** Its back at `s`, from its tail (0) to its head (1), and the way out of it there. */
  readonly back: (s: number) => Vec;
  readonly out: (s: number) => Vec;
  /** The way along it there, toward its head. */
  readonly ahead: (s: number) => Vec;
  /** Its belly under `s`. */
  readonly belly: (s: number) => Vec;
}

/**
 * Its back as an arc that turns from a dome, walking, to near a whole
 * circle, rolled, keeping its length. Walking, its belly is flat under
 * the dome; as it bends, its body is a band of one depth along the arc,
 * the belly and legs on the inside of the curve, and it keeps that depth
 * as it rolls. Rolled, the arc's radius is its back's length over the
 * turn, and that is the band's depth, so the ball is whole.
 */
export function sideOf(curl: number): Side {
  const turn = lerp(DOME, BALL, curl);
  const r = BACK / turn;
  const r0 = BACK / DOME;
  const flat = r0 * libm.cos(DOME / 2) - END;
  const band = smoothstep(clamp(curl / 0.4));
  const depth = (s: number): number => {
    const a = DOME * (s - 0.5);
    return lerp((r0 * libm.cos(a) - flat) / libm.cos(a), DEEP, band);
  };
  const angle = (s: number): number => turn * (s - 0.5);
  const out = (s: number): Vec => [libm.sin(angle(s)), libm.cos(angle(s))];
  // Its center where a walking one's belly is flat on the ground, and
  // where a rolled one rests on it.
  const low = Math.min(
    ...span(0, 1, 24).map((s) => {
      const o = out(s);
      return Math.min(r * o[1], Math.max(0, r - depth(s)) * o[1]);
    }),
  );
  const centre: Vec = [0, LEGS * (1 - curl) - low];
  return {
    out,
    back: (s) => plus(centre, times(out(s), r)),
    ahead: (s) => [libm.cos(angle(s)), -libm.sin(angle(s))],
    belly: (s) => plus(centre, times(out(s), Math.max(0, r - depth(s)))),
  };
}

function plateSide(side: Side, from: number, to: number): Vec[] {
  const ss = span(Math.max(0, from - OVER), to, 6);
  return [
    ...ss.map((s) => plus(side.back(s), times(side.out(s), 0.003))),
    ...ss
      .slice()
      .reverse()
      .map((s) => side.belly(s)),
  ];
}

function drawSide(b: IsopodBuild): Drawing {
  const c = b.colors;
  const curl = b.curl;
  const side = sideOf(curl);
  const seam = darker(c.body, 0.2);
  // Its legs fold in as it rolls, and are inside the ball once it is.
  const fold = smoothstep(clamp(curl / 0.8));
  const near: Vec[][] = [];
  const far: Vec[][] = [];
  const feet: Vec[] = [];
  if (curl < 0.9) {
    for (const [i, [, from, to]] of PEREON.entries()) {
      const s = (from + to) / 2;
      const hip = plus(side.belly(s), times(side.out(s), 0.012));
      const dx = lerp(-0.05, 0.05, i / 6);
      const ground: Vec = [hip[0] + dx, 0];
      const tucked = minus(hip, times(side.out(s), 0.035));
      const foot = mixed(ground, tucked, fold);
      const knee = plus(mixed(hip, foot, 0.45), times(side.ahead(s), 0.012));
      near.push([hip, knee, foot]);
      far.push([hip, knee, foot].map((p) => plus(p, [-0.014, 0.008])));
      feet.push(foot);
    }
  }
  // Its antennae, drawn in as it rolls.
  const reach = 1 - smoothstep(clamp(curl / 0.7));
  const antennae: Vec[][] = [];
  if (reach > 0.05) {
    const s = 0.985;
    const root = mixed(side.back(s), side.belly(s), 0.7);
    const t = side.ahead(s);
    // Ahead of its head and a little up, the flagellum turned up.
    const a = plus(root, times(rot(t, 30), 0.13 * reach));
    const k = plus(a, times(rot(t, 48), 0.1 * reach));
    antennae.push([root, a, k, plus(k, times(rot(t, 62), 0.12 * reach))]);
  }
  const eye = mixed(side.back(0.955), side.belly(0.955), 0.3);
  const spots: [number, number, number][] = b.spots
    ? PEREON.map(([, from, to]): [number, number, number] => {
        const m = mixed(
          side.back((from + to) / 2),
          side.belly((from + to) / 2),
          0.42,
        );
        return [m[0], m[1], 0.012];
      })
    : [];
  const seams = EDGES.slice(1).map(([, from]) => [
    plus(side.back(from), times(side.out(from), 0.003)),
    mixed(side.back(from), side.belly(from), 0.88),
  ]);
  const shine = span(0.03, 0.97, 30).map((s) =>
    minus(side.back(s), times(side.out(s), 0.012)),
  );
  const tergites = EDGES.filter(([k]) => k === "pereon" || k === "pleon");
  const head = EDGES[EDGES.length - 1]!;
  const els: Element[] = [
    ...(far.length > 0
      ? part("legsFar", [strokes(far, darker(c.legs, 0.18), 0.015)])
      : []),
    ...(near.length > 0 ? part("legs", [strokes(near, c.legs, 0.016)]) : []),
    ...(antennae.length > 0
      ? part("antennae", [
          strokes(
            antennae.map((a) => a.slice(0, 3)),
            c.antennae,
            0.02,
          ),
          strokes(
            antennae.map((a) => a.slice(2)),
            lighter(c.antennae, 0.12),
            0.012,
          ),
        ])
      : []),
    ...part("pleotelson", [
      soft([plateSide(side, 0, EDGES[0]![2])], c.body, PLATE),
    ]),
    ...part("tergites", [
      soft(
        tergites.map(([, from, to]) => plateSide(side, from, to)),
        c.body,
        PLATE,
      ),
      ...(spots.length > 0 ? [dots(spots, c.spots, { opacity: 0.5 })] : []),
    ]),
    ...part("head", [soft([plateSide(side, head[1], 1)], c.body, PLATE)]),
    ...part("seams", [
      strokes(seams, seam, 0.006),
      strokes([shine], lighter(c.body, 0.12), 0.008, { opacity: 0.7 }),
    ]),
    ...part("eyes", [dots([[eye[0], eye[1], 0.018]], c.eyes)]),
  ];
  const all = plateSide(side, 0, 1);
  const mid = (e: readonly [Kind, number, number]): number => (e[1] + e[2]) / 2;
  const on = (s: number, k: number): Vec =>
    mixed(side.back(s), side.belly(s), k);
  return {
    els,
    pts: [...all, ...near.flat(), ...far.flat(), ...antennae.flat()],
    anchors: {
      body: on(0.5, 0.3),
      back: on(0.06, 0.2),
      head: on(0.95, 0.4),
      tergites: on(mid(PEREON[3]!), 0.05),
      pereon: on(mid(PEREON[3]!), 0.3),
      pleon: on(mid(PLEON[2]!), 0.2),
      pleotelson: on(0.02, 0.3),
      eyes: eye,
      ...(antennae.length > 0 ? { antennae: antennae[0]![2]! } : {}),
      ...(feet.length > 0 ? { legs: mixed(near[3]![1]!, feet[3]!, 0.5) } : {}),
    },
  };
}

// ----- The whole --------------------------------------------------------------------

export function drawIsopod(b: IsopodBuild): Drawing {
  return b.view === "side" ? drawSide(b) : drawAbove(b);
}

const BOUNDS = new Map<string, [number, number, number, number]>();

/** Its room: the same however far it rolls. */
function boundsRight(b: IsopodBuild): [number, number, number, number] {
  const key = b.view;
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const base: IsopodBuild = { ...b, facing: "right", squash: 1 };
    const pts = (b.view === "side" ? [0, 0.25, 0.5, 0.75, 1] : [0]).flatMap(
      (curl) => drawIsopod({ ...base, curl }).pts,
    );
    const pad = 0.04;
    box = [
      Math.min(...pts.map((p) => p[0])) - pad,
      Math.min(...pts.map((p) => p[1])) - pad,
      Math.max(...pts.map((p) => p[0])) + pad,
      Math.max(...pts.map((p) => p[1])) + pad,
    ];
    BOUNDS.set(key, box);
  }
  return box;
}

export function isopodBounds(
  b: IsopodBuild,
): readonly [number, number, number, number] {
  const box = boundsRight(b);
  return b.facing === "left" ? mirrored(box) : box;
}

const middleOf = (b: IsopodBuild): number => {
  const [x0, , x1] = isopodBounds(b);
  return (x0 + x1) / 2;
};

/** A place in the drawing facing right, where it is as it faces or turns. */
function turned(b: IsopodBuild, [x, y]: Vec): Vec {
  const way = b.facing === "left" ? -1 : 1;
  const about = middleOf({ ...b, facing: "right" });
  return [middleOf(b) + way * b.squash * (x - about), y];
}

function figure(b: IsopodBuild): Element[] {
  const { els } = drawIsopod(b);
  const way = b.facing === "left" ? -1 : 1;
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(way * b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [way * b.squash, 1] as Vec,
            }),
      },
      lined(
        els,
        b.outline,
        ["head", "tergites", "pleotelson", "uropods"],
        ["plate"],
      ),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  spots: z.boolean().optional(),
  curl: z.number().default(0),
  /** From above, unless it rolls, which is drawn from the side. */
  view: z.enum(ISOPOD_VIEWS).optional(),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

const viewOf = (p: Props): IsopodView =>
  p.view ?? (p.curl > 0 ? "side" : "above");

function refuse(p: Props): void {
  if (p.curl < 0 || p.curl > 1) {
    throw new RenderError(
      `"curl" goes from walking, 0, to rolled into a ball, 1, not ${p.curl}`,
      "curl",
    );
  }
  if (p.curl > 0 && viewOf(p) !== "side") {
    throw new RenderError(
      `"curl" rolls it into a ball, its back bending round, which is drawn from the side: give "view": "side", or leave "view" out`,
      "curl",
    );
  }
}

function buildOf(p: Props): IsopodBuild {
  refuse(p);
  return {
    spots: p.spots ?? false,
    curl: p.curl,
    view: viewOf(p),
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build an isopod's props make, for its tests. */
export const isopodBuild = (given: Record<string, unknown>): IsopodBuild =>
  buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): IsopodBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: IsopodBuild): Record<string, string> {
  const here = drawnKeys(drawIsopod(b).els);
  const out: Record<string, string> = {};
  if (!here.has("antennae")) {
    out["antennae"] =
      `it draws its antennae in as it rolls: give "curl" below 0.7`;
  }
  if (!here.has("legs")) {
    out["legs"] = `its legs are folded inside the ball: give "curl" below 0.9`;
  }
  if (!here.has("legsFar")) {
    out["legsFar"] =
      b.view === "side"
        ? `its legs are folded inside the ball: give "curl" below 0.9`
        : `from above the far side's legs are the other side's: give "view": "side"`;
  }
  for (const k of ["uropods", "antennules"]) {
    if (!here.has(k)) {
      out[k] = `they are too small to see from the side: give "view": "above"`;
    }
  }
  if (!here.has("seams")) {
    out["seams"] =
      `from above the plates' edges are part of "tergites": give "view": "side"`;
  }
  return out;
}

export const Isopod = component({
  describe:
    "A woodlouse that rolls into a ball, a pill bug, from above or the side: its back of hard plates, its head, antennae and legs, rolling up as it is touched.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawIsopod(b).anchors).map(([k, v]) => [k, turned(b, v)]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => isopodBounds(buildOf(p)),
});
